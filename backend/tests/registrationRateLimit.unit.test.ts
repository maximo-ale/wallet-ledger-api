import { jest } from '@jest/globals';
import request from 'supertest';

const counts = new Map<string, number>();
const redis = {
    incr: jest.fn(async (key: string) => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return count;
    }),
    expire: jest.fn(async () => 1),
    ttl: jest.fn(async () => 300),
};
const register = jest.fn(async () => ({
    token: 'access-token',
    refreshToken: 'refresh-token',
    refreshTokenExpiresAt: new Date(Date.now() + 60_000),
}));

jest.unstable_mockModule('../src/config/config.js', () => ({ default: {} }));
jest.unstable_mockModule('../src/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('../src/models/user/userService.js', () => ({ register }));

const { default: app } = await import('../src/app.js');

const post = (email: string) => request(app)
    .post('/api/user/register')
    .send({ name: 'rate-limit', email, password: 'password123' });

beforeEach(() => {
    counts.clear();
    jest.replaceProperty(process, 'env', { ...process.env, ENVIRONMENT: 'development' });
});

afterEach(() => {
    jest.restoreAllMocks();
});

it('enforces one registration limit across different emails from the same IP', async () => {
    for (let i = 0; i < 10; i++) {
        await post(`user${i}@example.com`).expect(201);
    }

    await post('another@example.com').expect(429);
    expect(register).toHaveBeenCalledTimes(10);
    expect(redis.expire).toHaveBeenCalledTimes(1);
    expect(redis.expire).toHaveBeenCalledWith(expect.any(String), 300);
});

it('ignores client-supplied forwarding headers with the default proxy configuration', async () => {
    await post('user@example.com').expect(201);
    await post('user@example.com')
        .set('X-Forwarded-For', '203.0.113.10')
        .set('Forwarded', 'for=203.0.113.10')
        .expect(201);

    expect(redis.incr).toHaveBeenCalledTimes(2);
    expect(redis.incr.mock.calls[1]).toEqual(redis.incr.mock.calls[0]);
});
