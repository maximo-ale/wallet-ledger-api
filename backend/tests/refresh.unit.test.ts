import { jest } from '@jest/globals';
import type { PoolClient } from 'pg';
import type { CreateRefreshTokenSession } from '../src/models/refreshTokens/refreshTokenInterface.js';

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 0, 1);
let familyExpiresAt: Date;
const createSession = jest.fn<(client: PoolClient, data: CreateRefreshTokenSession) => Promise<unknown>>();
jest.unstable_mockModule('../src/models/refreshTokens/refreshTokenRepository.js', () => ({
    findSessionByTokenHash: async () => ({ familyId: 'family-id' }),
    lockFamily: async () => {},
    consumeSession: async () => ({ userId: 'user-id', familyId: 'family-id', familyExpiresAt }),
    createSession,
}));
jest.unstable_mockModule('../src/models/user/userRepository.js', () => ({
    findUserById: async () => ({ userId: 'user-id', role: 'user' }),
}));
jest.unstable_mockModule('../src/db/transactionManager.js', () => ({
    withTransaction: async (callback: (client: PoolClient) => Promise<unknown>) => callback({} as PoolClient),
}));
const { refresh } = await import('../src/models/user/userService.js');

beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(now);
    createSession.mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

it.each([7 * day + 1, 7 * day, 7 * day - 1, 1])(
    'caps rotation with %i milliseconds remaining in the family', async remaining => {
        familyExpiresAt = new Date(now + remaining);
        const result = await refresh('a'.repeat(43));
        expect(result.refreshTokenExpiresAt).toEqual(new Date(now + Math.min(7 * day, remaining)));
        expect(createSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
            familyId: 'family-id', familyExpiresAt, expiresAt: result.refreshTokenExpiresAt,
        }));
    },
);

it.each([0, -1])('rejects rotation at or after family expiration (%i ms)', async remaining => {
    familyExpiresAt = new Date(now + remaining);
    await expect(refresh('a'.repeat(43))).rejects.toMatchObject({ message: 'Invalid refresh token' });
    expect(createSession).not.toHaveBeenCalled();
});
