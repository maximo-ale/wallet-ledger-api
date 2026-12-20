import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import pool from '../src/config/config.js';
import { withTransaction } from '../src/db/transactionManager.js';
import * as sessions from '../src/models/refreshTokens/refreshTokenRepository.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

describe('PostgreSQL refresh token sessions', () => {
    let client: PoolClient;
    let userId: string;
    let familyId: string;
    let familyExpiresAt: Date;

    beforeAll(createTables);

    beforeEach(async () => {
        await cleanDB();
        client = await pool.connect();
        const result = await client.query(`
            INSERT INTO users (name, email, password_hash)
            VALUES ('session-user', 'sessions@example.com', 'password-hash') RETURNING id;
        `);
        userId = result.rows[0].id;
        familyId = randomUUID();
        familyExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    });

    afterEach(() => client.release());

    const create = (token = 'refresh-token', expiresAt = new Date(Date.now() + 60_000)) =>
        sessions.createSession(client, { userId, familyId, familyExpiresAt, tokenHash: digest(token), expiresAt });

    it('persists only the digest and round-trips session metadata', async () => {
        const session = await create();
        expect(session).toEqual({
            sessionId: expect.any(String), userId, familyId, familyExpiresAt, tokenHash: digest('refresh-token'),
            expiresAt: expect.any(Date), createdAt: expect.any(Date), consumedAt: null, revokedAt: null,
        });
        expect(await sessions.findSessionByTokenHash(client, session.tokenHash)).toEqual(session);
        const stored = await client.query('SELECT * FROM refresh_token_sessions');
        expect(stored.rows[0].token_hash).toBe(digest('refresh-token'));
        expect(JSON.stringify(stored.rows)).not.toContain('refresh-token');
        expect(await sessions.findSessionByTokenHash(client, digest('unknown'))).toBeNull();
    });

    it('retains consumed hashes and family information after rotation', async () => {
        const original = await create();
        const replacement = await withTransaction(async transaction => {
            expect(await sessions.consumeSession(transaction, original.tokenHash)).toMatchObject({
                consumedAt: expect.any(Date),
            });
            return sessions.createSession(transaction, {
                userId, familyId, familyExpiresAt, tokenHash: digest('replacement'), expiresAt: original.expiresAt,
            });
        });

        expect(await sessions.consumeSession(client, original.tokenHash)).toBeNull();
        expect(await sessions.findSessionByTokenHash(client, original.tokenHash)).toMatchObject({
            sessionId: original.sessionId, familyId: replacement.familyId, consumedAt: expect.any(Date),
        });
        expect(await sessions.findSessionByTokenHash(client, replacement.tokenHash)).toEqual(replacement);
    });

    it('allows only one concurrent consumer', async () => {
        const original = await create();
        const otherClient = await pool.connect();
        try {
            const results = await Promise.all([
                sessions.consumeSession(client, original.tokenHash),
                sessions.consumeSession(otherClient, original.tokenHash),
            ]);
            expect(results.filter(result => result !== null)).toHaveLength(1);
        } finally {
            otherClient.release();
        }
    });

    it('rolls consumption back if replacement persistence fails', async () => {
        const original = await create();
        await expect(withTransaction(async transaction => {
            await sessions.consumeSession(transaction, original.tokenHash);
            await sessions.createSession(transaction, {
                userId, familyId, familyExpiresAt, tokenHash: original.tokenHash, expiresAt: original.expiresAt,
            });
        })).rejects.toMatchObject({ code: '23505' });
        expect(await sessions.findSessionByTokenHash(client, original.tokenHash)).toEqual(original);
    });

    it('retains expired tokens but refuses to consume them', async () => {
        const expired = await create('expired', new Date(Date.now() - 60_000));
        expect(await sessions.consumeSession(client, expired.tokenHash)).toBeNull();
        expect(await sessions.findSessionByTokenHash(client, expired.tokenHash)).toEqual(expired);
        expect(await sessions.consumeSession(client, digest('unknown'))).toBeNull();
    });

    it('rejects an expired family even when the individual token has time remaining', async () => {
        familyExpiresAt = new Date(Date.now() - 1);
        const expired = await create();
        expect(await sessions.hasActiveSession(userId, familyId)).toBe(false);
        expect(await sessions.consumeSession(client, expired.tokenHash)).toBeNull();
    });

    it('revokes the whole family, preserves history, and leaves other families active', async () => {
        const original = await create();
        await sessions.consumeSession(client, original.tokenHash);
        const replacement = await create('replacement');
        familyId = randomUUID();
        const unrelated = await create('unrelated');

        await sessions.revokeFamily(client, original.familyId);
        const revoked = await sessions.findSessionByTokenHash(client, original.tokenHash);
        expect(revoked).toMatchObject({ consumedAt: expect.any(Date), revokedAt: expect.any(Date) });
        expect(await sessions.findSessionByTokenHash(client, replacement.tokenHash)).toMatchObject({
            revokedAt: expect.any(Date),
        });
        expect(await sessions.consumeSession(client, replacement.tokenHash)).toBeNull();
        await sessions.revokeFamily(client, original.familyId);
        expect(await sessions.findSessionByTokenHash(client, original.tokenHash)).toEqual(revoked);
        expect(await sessions.consumeSession(client, unrelated.tokenHash)).not.toBeNull();
    });

    it('rejects duplicate hashes, raw tokens, and unknown users', async () => {
        const original = await create();
        await expect(create()).rejects.toMatchObject({ code: '23505' });
        await expect(sessions.createSession(client, {
            userId, familyId, familyExpiresAt, tokenHash: 'raw-refresh-token', expiresAt: original.expiresAt,
        })).rejects.toMatchObject({ code: '23514' });
        await expect(sessions.createSession(client, {
            userId: randomUUID(), familyId, familyExpiresAt, tokenHash: digest('other'), expiresAt: original.expiresAt,
        })).rejects.toMatchObject({ code: '23503' });
    });

    it('can recreate tables in an existing database without losing data', async () => {
        const original = await create();
        await createTables();
        await createTables();
        expect(await sessions.findSessionByTokenHash(client, original.tokenHash)).toEqual(original);
        expect((await client.query('SELECT id FROM users WHERE id = $1', [userId])).rowCount).toBe(1);
    });

    it('backfills existing families from their first session and caps their tokens', async () => {
        const original = await create();
        await create('replacement');
        const startedAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
        await client.query('UPDATE refresh_token_sessions SET created_at = $1 WHERE id = $2', [startedAt, original.sessionId]);
        await client.query('ALTER TABLE refresh_token_sessions DROP COLUMN family_expires_at');
        await createTables();
        await createTables();
        const expected = new Date(startedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
        const stored = (await client.query('SELECT * FROM refresh_token_sessions')).rows;
        expect(stored).toHaveLength(2);
        for (const session of stored) {
            expect(session.family_expires_at).toEqual(expected);
            expect(session.expires_at).toEqual(expected);
        }
        expect(await sessions.consumeSession(client, original.tokenHash)).toBeNull();
    });
});
