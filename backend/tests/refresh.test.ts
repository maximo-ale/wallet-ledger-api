import request from 'supertest';
import JWT from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import app from '../src/app.js';
import pool from '../src/config/config.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser } from './testHelper.js';
import { withTransaction } from '../src/db/transactionManager.js';
import * as sessions from '../src/models/refreshTokens/refreshTokenRepository.js';

const endpoint = '/api/user/refresh';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

describe('POST /api/user/refresh', () => {
    let token: string;
    let userId: string;
    let familyId: string;

    beforeAll(createTables);
    beforeEach(async () => {
        await cleanDB();
        const user = await createUser({
            name: 'refresh-user', email: 'refresh@example.com', password: '123456', role: 'admin',
        }, undefined, false);
        userId = user.userId;
        familyId = randomUUID();
        token = randomBytes(32).toString('base64url');
        await withTransaction(client => sessions.createSession(client, {
            userId, familyId, tokenHash: digest(token), expiresAt: new Date(Date.now() + 60_000),
            familyExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        }));
    });

    const refresh = (cookie = `refreshToken=${token}`) =>
        request(app).post(endpoint).set('Cookie', cookie);

    it('preserves the original family deadline across rotations and caps the cookie expiration', async () => {
        const deadline = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
        await pool.query('UPDATE refresh_token_sessions SET family_expires_at = $1', [deadline]);
        let cookie = `refreshToken=${token}`;
        for (let i = 0; i < 3; i++) {
            const res = await refresh(cookie);
            expect(res.status).toBe(200);
            expect(res.get('Set-Cookie')![0]).toContain(`Expires=${deadline.toUTCString()}`);
            cookie = res.get('Set-Cookie')![0].split(';')[0];
        }
        const stored = (await pool.query('SELECT * FROM refresh_token_sessions ORDER BY created_at')).rows;
        expect(stored).toHaveLength(4);
        expect(stored.every(row => row.family_expires_at.getTime() === deadline.getTime())).toBe(true);
        expect(stored.slice(1).every(row => row.expires_at.getTime() === deadline.getTime())).toBe(true);
    });

    it('rotates within the same family and returns an access token and matching cookie', async () => {
        const res = await refresh(`other=value; refreshToken=${token}; another=value`);
        expect(res.status).toBe(200);
        const claims = JWT.verify(res.body, process.env.JWT_SECRET!) as JWT.JwtPayload;
        expect(claims).toMatchObject({ userId, role: 'admin', familyId });
        expect(claims.exp! - claims.iat!).toBe(15 * 60);
        const cookie = res.get('Set-Cookie')![0];
        const replacement = cookie.split(';')[0].split('=')[1];
        expect(replacement).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(replacement).not.toBe(token);
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('SameSite=Strict');
        expect(cookie).toContain('Path=/api/user');
        expect(res.text).not.toContain(replacement);
        const stored = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
        expect(stored).toHaveLength(2);
        expect(stored.find(row => row.token_hash === digest(token))).toMatchObject({
            consumed_at: expect.any(Date), revoked_at: null,
        });
        const next = stored.find(row => row.token_hash === digest(replacement));
        expect(next).toMatchObject({ user_id: userId, family_id: familyId, consumed_at: null, revoked_at: null });
        expect(next.expires_at.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);
        expect(cookie).toContain(`Expires=${next.expires_at.toUTCString()}`);
        expect((await refresh(`refreshToken=${replacement}`)).status).toBe(200);
    });

    it.each(['missing', 'empty', 'malformed', 'bad encoding', 'unknown', 'expired', 'family expired', 'revoked', 'consumed', 'deleted user'])(
        'rejects %s tokens without issuing credentials', async state => {
            let cookie = `refreshToken=${token}`;
            if (state === 'missing') cookie = 'other=value';
            if (state === 'empty') cookie = 'refreshToken=';
            if (state === 'malformed') cookie = 'refreshToken=invalid';
            if (state === 'bad encoding') cookie = 'refreshToken=%ZZ';
            if (state === 'unknown') cookie = `refreshToken=${randomBytes(32).toString('base64url')}`;
            if (state === 'family expired') await pool.query('UPDATE refresh_token_sessions SET family_expires_at = clock_timestamp()');
            if (state === 'expired') await pool.query('UPDATE refresh_token_sessions SET expires_at = NOW() - INTERVAL \'1 second\'');
            if (state === 'revoked') await withTransaction(client => sessions.revokeFamily(client, familyId));
            if (state === 'consumed') await withTransaction(client => sessions.consumeSession(client, digest(token)));
            if (state === 'deleted user') await pool.query('UPDATE users SET deleted_at = NOW() WHERE id = $1', [userId]);
            const res = await refresh(cookie);
            expect(res.status).toBe(401);
            expect(res.body).toEqual({ message: 'Invalid refresh token', code: 401 });
            expect(res.get('Set-Cookie')).toBeUndefined();
            const stored = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
            expect(stored).toHaveLength(1);
            if (state !== 'consumed') expect(stored[0].consumed_at).toBeNull();
        },
    );

    it.each(['consumed', 'expired', 'revoked'])(
        'commits family revocation when a %s ancestor is reused and leaves other families usable', async state => {
            const unrelated = randomBytes(32).toString('base64url');
            await withTransaction(client => sessions.createSession(client, {
                userId, familyId: randomUUID(), tokenHash: digest(unrelated),
                familyExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                expiresAt: new Date(Date.now() + 60_000),
            }));
            const first = await refresh();
            expect(first.status).toBe(200);
            const second = await refresh(first.get('Set-Cookie')![0].split(';')[0]);
            expect(second.status).toBe(200);
            const currentCookie = second.get('Set-Cookie')![0].split(';')[0];
            if (state === 'expired') await pool.query(
                "UPDATE refresh_token_sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1",
                [digest(token)],
            );
            if (state === 'revoked') await pool.query(
                'UPDATE refresh_token_sessions SET revoked_at = NOW() WHERE token_hash = $1', [digest(token)],
            );

            const replay = await refresh();
            expect(replay.status).toBe(401);
            expect(replay.body).toEqual({ message: 'Invalid refresh token', code: 401 });
            expect(replay.get('Set-Cookie')).toBeUndefined();
            // A separate connection observes revocation after the error response.
            const stored = (await pool.query(
                'SELECT * FROM refresh_token_sessions WHERE family_id = $1', [familyId],
            )).rows;
            expect(stored).toHaveLength(3);
            expect(stored.every(row => row.revoked_at instanceof Date)).toBe(true);
            expect((await refresh(currentCookie)).status).toBe(401);
            expect((await refresh(`refreshToken=${unrelated}`)).status).toBe(200);
        },
    );

    it('allows one concurrent rotation then revokes its replacement on reuse', async () => {
        const results = await Promise.all([refresh(), refresh()]);
        expect(results.map(res => res.status).sort()).toEqual([200, 401]);
        expect((await pool.query('SELECT * FROM refresh_token_sessions')).rows).toHaveLength(2);
        const winner = results.find(res => res.status === 200)!;
        expect((await refresh(winner.get('Set-Cookie')![0].split(';')[0])).status).toBe(401);
        const stored = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
        expect(stored.every(row => row.revoked_at instanceof Date)).toBe(true);
    });

    it('revokes every generation when ancestor reuse races with a descendant rotation', async () => {
        const first = await refresh();
        expect(first.status).toBe(200);
        const currentCookie = first.get('Set-Cookie')![0].split(';')[0];
        const [replay, rotation] = await Promise.all([refresh(), refresh(currentCookie)]);
        expect(replay.status).toBe(401);
        expect([200, 401]).toContain(rotation.status);
        const stored = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
        expect(stored).toHaveLength(rotation.status === 200 ? 3 : 2);
        expect(stored.every(row => row.revoked_at instanceof Date)).toBe(true);
        if (rotation.status === 200) {
            expect((await refresh(rotation.get('Set-Cookie')![0].split(';')[0])).status).toBe(401);
        }
    });

    it('rolls back rotation and sends no cookie if access token generation fails', async () => {
        const secret = process.env.JWT_SECRET;
        try {
            delete process.env.JWT_SECRET;
            const res = await refresh();
            expect(res.status).toBe(500);
            expect(res.get('Set-Cookie')).toBeUndefined();
            const stored = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
            expect(stored).toHaveLength(1);
            expect(stored[0].consumed_at).toBeNull();
        } finally {
            if (secret !== undefined) process.env.JWT_SECRET = secret;
        }
        expect((await refresh()).status).toBe(200);
    });
});
