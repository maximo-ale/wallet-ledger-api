import { jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import JWT from 'jsonwebtoken';
import express from 'express';
import request from 'supertest';
import type { PoolClient } from 'pg';
import type { CreateRefreshTokenSession } from '../src/models/refreshTokens/refreshTokenInterface.js';

const createSession = jest.fn<(client: PoolClient, data: CreateRefreshTokenSession) => Promise<unknown>>();
const client = {} as PoolClient;
jest.unstable_mockModule('../src/models/user/userRepository.js', () => ({
    findUserByNameOrEmail: jest.fn(async () => ({
        userId: 'user-id', role: 'user', password: bcrypt.hashSync('123456', 4),
    })),
}));
jest.unstable_mockModule('../src/models/refreshTokens/refreshTokenRepository.js', () => ({ createSession }));
jest.unstable_mockModule('../src/db/transactionManager.js', () => ({
    withTransaction: async (callback: (client: PoolClient) => Promise<unknown>) => callback(client),
}));

const { login } = await import('../src/models/user/userController.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const app = express().use(express.json()).post('/login', login).use(errorHandler);
const originalNodeEnv = process.env.NODE_ENV;
const originalEnvironment = process.env.ENVIRONMENT;
const originalSecret = process.env.JWT_SECRET;
const loginRequest = () => request(app).post('/login').send({ nameOrEmail: 'user', password: '123456' });

beforeEach(() => {
    createSession.mockResolvedValue({});
    process.env.JWT_SECRET = 'login-unit-test-secret';
    process.env.NODE_ENV = 'test';
    process.env.ENVIRONMENT = 'test';
});

afterEach(() => {
    for (const [key, value] of Object.entries({
        NODE_ENV: originalNodeEnv, ENVIRONMENT: originalEnvironment, JWT_SECRET: originalSecret,
    })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

it.each(['NODE_ENV', 'ENVIRONMENT'])('sets Secure in production via %s', async key => {
    process.env[key] = 'production';
    const res = await loginRequest();
    expect(res.status).toBe(200);
    expect(res.get('Set-Cookie')![0]).toContain('; Secure;');
});

it('issues independent tokens and families on repeated logins with matching lifetimes', async () => {
    const startedAt = Date.now();
    const tokens: string[] = [];
    for (let i = 0; i < 2; i++) {
        const res = await loginRequest();
        expect(res.status).toBe(200);
        const cookie = res.get('Set-Cookie')![0];
        expect(cookie).not.toContain('; Secure');
        const token = cookie.split(';')[0].split('=')[1];
        tokens.push(token);
        const [sessionClient, session] = createSession.mock.calls[i];
        const claims = JWT.verify(res.body, process.env.JWT_SECRET!) as JWT.JwtPayload;
        expect(claims).toMatchObject({ userId: 'user-id', role: 'user', familyId: session.familyId });
        expect(claims.exp! - claims.iat!).toBe(15 * 60);
        expect(sessionClient).toBe(client);
        expect(session.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
        expect(session.expiresAt.getTime()).toBeGreaterThanOrEqual(startedAt + 7 * 24 * 60 * 60 * 1000);
        expect(session.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 7 * 24 * 60 * 60 * 1000);
        expect(session.familyExpiresAt.getTime()).toBeGreaterThanOrEqual(startedAt + 30 * 24 * 60 * 60 * 1000);
        expect(session.familyExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 24 * 60 * 60 * 1000);
        expect(cookie).toContain(`Expires=${session.expiresAt.toUTCString()}`);
    }
    expect(tokens[0]).not.toBe(tokens[1]);
    expect(createSession.mock.calls[0][1].familyId).not.toBe(createSession.mock.calls[1][1].familyId);
});

it('does not send tokens or a cookie if session persistence fails', async () => {
    createSession.mockRejectedValueOnce(new Error('Session persistence failed'));
    const res = await loginRequest();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: 'Internal server error' });
    expect(res.get('Set-Cookie')).toBeUndefined();
});

it('does not send tokens or a cookie if access token generation fails', async () => {
    delete process.env.JWT_SECRET;
    const res = await loginRequest();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: 'Internal server error' });
    expect(res.get('Set-Cookie')).toBeUndefined();
});
