import request from 'supertest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import app from '../src/app.js';
import pool from '../src/config/config.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser } from './testHelper.js';
import { withTransaction } from '../src/db/transactionManager.js';
import * as sessions from '../src/models/refreshTokens/refreshTokenRepository.js';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

describe('POST /api/user/logout', () => {
    let token: string;
    let userId: string;
    let familyId: string;

    beforeAll(createTables);
    beforeEach(async () => {
        await cleanDB();
        const user = await createUser({
            name: 'logout-user', email: 'logout@example.com', password: '123456', role: 'user',
        }, undefined, false);
        userId = user.userId;
        familyId = randomUUID();
        token = randomBytes(32).toString('base64url');
        await addSession(token, familyId);
    });

    const addSession = (value: string, family: string) => withTransaction(client => sessions.createSession(client, {
        userId, familyId: family, tokenHash: digest(value), expiresAt: new Date(Date.now() + 60_000),
        familyExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    }));
    const logout = (cookie?: string) => {
        const req = request(app).post('/api/user/logout');
        return cookie === undefined ? req : req.set('Cookie', cookie);
    };
    const refresh = (cookie = `refreshToken=${token}`) =>
        request(app).post('/api/user/refresh').set('Cookie', cookie);
    const familySessions = async () => (await pool.query(
        'SELECT * FROM refresh_token_sessions WHERE family_id = $1', [familyId],
    )).rows;
    const expectClearedCookie = (res: request.Response) => {
        expect(res.status).toBe(204);
        expect(res.text).toBe('');
        const cookie = res.get('Set-Cookie')![0];
        expect(cookie).toContain('refreshToken=;');
        expect(cookie).toContain('Path=/api/user');
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('SameSite=Strict');
        expect(cookie).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
    };

    it('revokes only the identified family and is idempotent', async () => {
        const unrelated = randomBytes(32).toString('base64url');
        await addSession(unrelated, randomUUID());
        const cookie = `other=value; refreshToken=${token}; another=value`;
        expectClearedCookie(await logout(cookie));
        expectClearedCookie(await logout(cookie));
        expect((await familySessions()).every(row => row.revoked_at instanceof Date)).toBe(true);
        expect((await refresh()).status).toBe(401);
        expect((await refresh(`refreshToken=${unrelated}`)).status).toBe(200);
    });

    it.each([undefined, 'other=value', 'refreshToken=', 'refreshToken=invalid', 'refreshToken=%ZZ',
        `refreshToken=${randomBytes(32).toString('base64url')}`])(
        'clears the cookie for missing or invalid tokens (%s)', async cookie => {
            expectClearedCookie(await logout(cookie));
            const stored = await familySessions();
            expect(stored).toHaveLength(1);
            expect(stored[0].revoked_at).toBeNull();
        },
    );

    it.each(['consumed', 'expired', 'revoked'])(
        'revokes every generation using a %s ancestor', async state => {
            const first = await refresh();
            expect(first.status).toBe(200);
            const second = await refresh(first.get('Set-Cookie')![0].split(';')[0]);
            expect(second.status).toBe(200);
            if (state === 'expired') await pool.query(
                "UPDATE refresh_token_sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1",
                [digest(token)],
            );
            if (state === 'revoked') await pool.query(
                'UPDATE refresh_token_sessions SET revoked_at = NOW() WHERE token_hash = $1', [digest(token)],
            );

            expectClearedCookie(await logout(`refreshToken=${token}`));
            const stored = await familySessions();
            expect(stored).toHaveLength(3);
            expect(stored.every(row => row.revoked_at instanceof Date)).toBe(true);
            expect((await refresh(second.get('Set-Cookie')![0].split(';')[0])).status).toBe(401);
        },
    );

    it.each(['current', 'ancestor'])('revokes replacements when logout with the %s token races with refresh', async state => {
        let currentCookie = `refreshToken=${token}`;
        if (state === 'ancestor') {
            const first = await refresh();
            expect(first.status).toBe(200);
            currentCookie = first.get('Set-Cookie')![0].split(';')[0];
        }
        const [rotation, loggedOut] = await Promise.all([
            refresh(currentCookie), logout(`refreshToken=${token}`),
        ]);
        expectClearedCookie(loggedOut);
        expect([200, 401]).toContain(rotation.status);
        const stored = await familySessions();
        expect(stored).toHaveLength((state === 'ancestor' ? 2 : 1) + (rotation.status === 200 ? 1 : 0));
        expect(stored.every(row => row.revoked_at instanceof Date)).toBe(true);
        if (rotation.status === 200) {
            expect((await refresh(rotation.get('Set-Cookie')![0].split(';')[0])).status).toBe(401);
        }
    });
});
