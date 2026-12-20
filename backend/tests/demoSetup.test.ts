import request from 'supertest';
import JWT from 'jsonwebtoken';
import app from '../src/app.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import pool from '../src/config/config.js';

describe('Quick Demo Setup authentication', () => {
    beforeAll(createTables);
    beforeEach(cleanDB);

    it('allows credentialed requests from the frontend origin', async() => {
        const response = await request(app)
            .options('/api/user/login')
            .set('Origin', 'http://localhost:5173')
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'content-type');

        expect(response.status).toBe(204);
        expect(response.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
        expect(response.get('Access-Control-Allow-Credentials')).toBe('true');
    });

    it('issues usable demo tokens and restores the sender from its HttpOnly refresh cookie', async() => {
        const browser = request.agent(app);
        const startedAt = Date.now();
        const credentials = (role: string) => ({
            name: `demo-${role}`,
            email: `demo-${role}@example.com`,
            password: 'demo-pass-123',
        });
        const sender = await browser.post('/api/user/register').send(credentials('sender')).expect(201);
        const recipient = await browser.post('/api/user/register').send(credentials('recipient')).expect(201);

        for (const user of [sender, recipient]) {
            const claims = JWT.verify(user.body.token, process.env.JWT_SECRET!) as JWT.JwtPayload;
            expect(claims).toMatchObject({ userId: user.body.userId, role: 'user' });
            expect(claims.familyId).toEqual(expect.any(String));
            const account = await browser.get('/api/account/me')
                .set('Authorization', `Bearer ${user.body.token}`).expect(200);
            expect(account.body.account.accountId).toBe(user.body.account.accountId);
        }

        const login = await browser.post('/api/user/login').send({
            nameOrEmail: credentials('sender').email,
            password: credentials('sender').password,
        }).expect(200);
        const cookie = login.get('Set-Cookie')![0];
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('SameSite=Strict');
        expect(cookie).toContain('Path=/api/user');
        expect(cookie).toContain('Expires=');
        expect(login.text).not.toContain(cookie.split(';')[0].split('=')[1]);

        // A page reload loses the in-memory access token; only the cookie remains.
        const restored = await browser.post('/api/user/refresh')
            .set('Origin', 'http://localhost:5173').expect(200);
        expect(restored.get('Access-Control-Allow-Credentials')).toBe('true');
        const claims = JWT.verify(restored.body, process.env.JWT_SECRET!) as JWT.JwtPayload;
        const loginClaims = JWT.verify(login.body, process.env.JWT_SECRET!) as JWT.JwtPayload;
        expect(claims).toMatchObject({ userId: sender.body.userId, familyId: loginClaims.familyId });
        expect(restored.get('Set-Cookie')![0]).toContain('HttpOnly');
        expect(restored.get('Set-Cookie')![0].split(';')[0]).not.toBe(cookie.split(';')[0]);
        const account = await browser.get('/api/account/me')
            .set('Authorization', `Bearer ${restored.body}`).expect(200);
        expect(account.body.account.accountId).toBe(sender.body.account.accountId);
        await browser.post('/api/user/refresh').expect(200);

        const sessions = (await pool.query('SELECT * FROM refresh_token_sessions')).rows;
        expect(new Set(sessions.map(session => session.family_id)).size).toBe(3);
        for (const session of sessions) {
            expect(session.family_expires_at.getTime()).toBeGreaterThanOrEqual(startedAt + 30 * 24 * 60 * 60 * 1000);
            expect(session.family_expires_at.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 24 * 60 * 60 * 1000);
            expect(session.expires_at.getTime()).toBeGreaterThanOrEqual(startedAt + 7 * 24 * 60 * 60 * 1000);
            expect(session.expires_at.getTime()).toBeLessThanOrEqual(Date.now() + 7 * 24 * 60 * 60 * 1000);
        }
        const senderFamily = sessions.filter(session => session.family_id === loginClaims.familyId);
        expect(senderFamily).toHaveLength(3);
        expect(new Set(senderFamily.map(session => session.family_expires_at.getTime())).size).toBe(1);
    });
});
