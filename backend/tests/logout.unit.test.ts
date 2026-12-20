import { jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import type { PoolClient } from 'pg';

const client = {} as PoolClient;
const findSessionByTokenHash = jest.fn(async (_client: PoolClient, _hash: string) => ({ familyId: 'family-id' }));
const lockFamily = jest.fn(async (_client: PoolClient, _familyId: string) => {});
const revokeFamily = jest.fn(async (_client: PoolClient, _familyId: string) => {});
jest.unstable_mockModule('../src/models/refreshTokens/refreshTokenRepository.js', () => ({
    findSessionByTokenHash, lockFamily, revokeFamily,
}));
jest.unstable_mockModule('../src/db/transactionManager.js', () => ({
    withTransaction: async (callback: (client: PoolClient) => Promise<unknown>) => callback(client),
}));

const { logout } = await import('../src/models/user/userController.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const app = express().post('/logout', logout).use(errorHandler);
const originalNodeEnv = process.env.NODE_ENV;
const originalEnvironment = process.env.ENVIRONMENT;

afterEach(() => {
    for (const [key, value] of Object.entries({ NODE_ENV: originalNodeEnv, ENVIRONMENT: originalEnvironment })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

it.each(['NODE_ENV', 'ENVIRONMENT'])('clears the cookie with Secure in production via %s', async key => {
    process.env[key] = 'production';
    const res = await request(app).post('/logout');
    expect(res.status).toBe(204);
    expect(res.get('Set-Cookie')![0]).toContain('; Secure;');
    expect(findSessionByTokenHash).not.toHaveBeenCalled();
});

it('looks up the token hash and locks its family before revoking on the same transaction', async () => {
    const token = 'a'.repeat(43);
    const res = await request(app).post('/logout').set('Cookie', `refreshToken=${token}`);
    expect(res.status).toBe(204);
    expect(findSessionByTokenHash).toHaveBeenCalledWith(client, createHash('sha256').update(token).digest('hex'));
    expect(lockFamily).toHaveBeenCalledWith(client, 'family-id');
    expect(revokeFamily).toHaveBeenCalledWith(client, 'family-id');
    expect(lockFamily.mock.invocationCallOrder[0]).toBeLessThan(revokeFamily.mock.invocationCallOrder[0]);
});

it('clears the cookie but reports failure if family revocation fails', async () => {
    revokeFamily.mockRejectedValueOnce(new Error('Revocation failed'));
    const res = await request(app).post('/logout').set('Cookie', `refreshToken=${'a'.repeat(43)}`);
    expect(res.status).toBe(500);
    expect(res.get('Set-Cookie')![0]).toContain('refreshToken=;');
    expect(res.body).toEqual({ message: 'Internal server error' });
});
