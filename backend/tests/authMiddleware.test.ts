import request from 'supertest';
import JWT from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import app from '../src/app.js';
import pool from '../src/config/config.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser } from './testHelper.js';
import type { UserWithTokenAndAccount } from '../src/models/user/userInterfaces.js';

describe('authentication session validation', () => {
    let user: UserWithTokenAndAccount;
    let familyId: string;
    const access = (token: string) => request(app).get('/api/account/me').set('Authorization', `Bearer ${token}`);

    beforeAll(createTables);
    beforeEach(async () => {
        await cleanDB();
        user = await createUser({
            name: 'session-user', email: 'auth@example.com', password: '123456', role: 'user',
        });
        familyId = (JWT.decode(user.token) as JWT.JwtPayload).familyId;
    });

    it('allows access with an active session belonging to the user', async () => {
        const res = await access(user.token);
        expect(res.status).toBe(200);
        expect(res.body.account.accountId).toBe(user.account.accountId);
    });

    it.each([
        { initialRole: 'admin', currentRole: 'user', beforeStatus: 200, afterStatus: 403 },
        { initialRole: 'user', currentRole: 'admin', beforeStatus: 403, afterStatus: 200 },
    ] as const)('uses the current database role after $initialRole changes to $currentRole', async ({
        initialRole, currentRole, beforeStatus, afterStatus,
    }) => {
        const roleUser = await createUser({
            name: 'role-user', email: 'role@example.com', password: '123456', role: initialRole,
        });
        const adminAccess = () => request(app).get('/api/user/all').set('Authorization', `Bearer ${roleUser.token}`);
        expect((JWT.decode(roleUser.token) as JWT.JwtPayload).role).toBe(initialRole);
        expect((await adminAccess()).status).toBe(beforeStatus);

        await pool.query('UPDATE users SET role = $1 WHERE id = $2', [currentRole, roleUser.userId]);

        expect((await adminAccess()).status).toBe(afterStatus);
        expect((await access(roleUser.token)).status).toBe(200);

        await pool.query('UPDATE users SET role = $1 WHERE id = $2', [initialRole, roleUser.userId]);

        expect((await adminAccess()).status).toBe(beforeStatus);
        expect((await access(roleUser.token)).status).toBe(200);
    });

    it('accepts registration tokens', async () => {
        const registered = await request(app).post('/api/user/register').send({
            name: 'new-user', email: 'new-auth@example.com', password: '123456',
        });
        expect(registered.status).toBe(201);
        expect((await access(registered.body.token)).status).toBe(200);
    });

    it('preserves access after rotation and rejects the whole family after logout', async () => {
        const login = await request(app).post('/api/user/login').send({ nameOrEmail: user.name, password: '123456' });
        expect(login.status).toBe(200);
        expect((await access(login.body)).status).toBe(200);
        const refreshed = await request(app).post('/api/user/refresh').set('Cookie', login.get('Set-Cookie')![0].split(';')[0]);
        expect(refreshed.status).toBe(200);
        expect((await access(login.body)).status).toBe(200);
        expect((await access(refreshed.body)).status).toBe(200);

        const logout = await request(app).post('/api/user/logout').set('Cookie', refreshed.get('Set-Cookie')![0].split(';')[0]);
        expect(logout.status).toBe(204);
        for (const token of [login.body, refreshed.body]) {
            const res = await access(token);
            expect(res.status).toBe(401);
            expect(res.body).toEqual({ message: 'Invalid session', code: 401 });
        }
        expect((await access(user.token)).status).toBe(200);
    });

    it.each(['expired', 'revoked', 'consumed', 'missing'])('rejects a family with only a %s session', async state => {
        if (state === 'expired') await pool.query("UPDATE refresh_token_sessions SET expires_at = NOW() - INTERVAL '1 second'");
        if (state === 'revoked') await pool.query('UPDATE refresh_token_sessions SET revoked_at = NOW()');
        if (state === 'consumed') await pool.query('UPDATE refresh_token_sessions SET consumed_at = NOW()');
        if (state === 'missing') await pool.query('DELETE FROM refresh_token_sessions');
        const res = await access(user.token);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Invalid session', code: 401 });
    });

    it('rejects a family belonging to another user even if both users have active sessions', async () => {
        const other = await createUser({
            name: 'other-user', email: 'other-auth@example.com', password: '123456', role: 'user',
        });
        const token = JWT.sign({ userId: other.userId, role: other.role, familyId }, process.env.JWT_SECRET!, { expiresIn: '15m' });
        expect((await access(token)).status).toBe(401);
        expect((await access(other.token)).status).toBe(200);
    });

    it.each([
        { familyId: undefined }, { familyId: null }, { familyId: 123 }, { familyId: '' },
        { familyId: 'invalid' }, { userId: undefined }, { userId: 123 }, { role: 'invalid' },
    ])('rejects missing or malformed credentials: %j', async overrides => {
        const token = JWT.sign({ userId: user.userId, role: user.role, familyId, ...overrides }, process.env.JWT_SECRET!, { expiresIn: '15m' });
        const res = await access(token);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Invalid token credentials', code: 401 });
    });

    it('rejects an unknown family even when the user has another active session', async () => {
        const token = JWT.sign({ userId: user.userId, role: user.role, familyId: randomUUID() }, process.env.JWT_SECRET!, { expiresIn: '15m' });
        expect((await access(token)).status).toBe(401);
    });

    it.each(['expired', 'invalid signature'])('rejects an %s JWT despite an active session', async state => {
        const token = JWT.sign({ userId: user.userId, role: user.role, familyId },
            state === 'invalid signature' ? 'wrong-secret' : process.env.JWT_SECRET!,
            { expiresIn: state === 'expired' ? -1 : '15m' });
        const res = await access(token);
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Invalid token', code: 401 });
    });
});
