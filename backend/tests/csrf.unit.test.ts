import { jest } from '@jest/globals';
import request from 'supertest';

const session = {
    token: 'access-token',
    refreshToken: 'replacement-refresh-token',
    refreshTokenExpiresAt: new Date(Date.now() + 60_000),
};
const register = jest.fn(async (_body: unknown) => session);
const login = jest.fn(async (_body: unknown) => session);
const refresh = jest.fn(async (_token: string | undefined) => session);
const logout = jest.fn(async (_token: string | undefined) => {});

jest.unstable_mockModule('../src/models/user/userService.js', () => ({
    register, login, refresh, logout,
}));
jest.unstable_mockModule('../src/config/config.js', () => ({ default: {} }));
jest.unstable_mockModule('../src/config/redis.js', () => ({ redis: {} }));

const { default: app } = await import('../src/app.js');
const trustedOrigin = 'http://localhost:5173';
const cookie = `refreshToken=${'a'.repeat(43)}`;
const endpoints = ['register', 'login', 'refresh', 'logout'];

const post = (endpoint: string) => request(app)
    .post(`/api/user/${endpoint}`)
    .set('Cookie', cookie)
    .send(endpoint === 'register'
        ? { name: 'csrf-test', email: 'csrf@example.com', password: 'password123' }
        : endpoint === 'login' ? { nameOrEmail: 'csrf-test', password: 'password123' } : {});

const expectNoAuthActions = () => {
    for (const action of [register, login, refresh, logout]) {
        expect(action).not.toHaveBeenCalled();
    }
};

describe.each(endpoints)('CSRF protection for %s', endpoint => {
    it.each([
        'https://attacker.example',
        'http://localhost:5174', // Same-site cookies do not isolate ports.
        'http://localhost:5173.attacker.example',
        'https://localhost:5173',
        'null',
        `${trustedOrigin}, https://attacker.example`,
    ])('rejects origin %s before any authentication action', async origin => {
        const response = await post(endpoint).set('Origin', origin);
        expect(response.status).toBe(403);
        expect(response.get('Set-Cookie')).toBeUndefined();
        expect(response.get('Access-Control-Allow-Origin')).toBeUndefined();
        expect(response.get('Access-Control-Allow-Credentials')).toBeUndefined();
        expectNoAuthActions();
    });

    it('rejects a simple form POST from an untrusted same-site origin', async () => {
        const response = await request(app).post(`/api/user/${endpoint}`)
            .set('Origin', 'http://localhost:5174')
            .set('Sec-Fetch-Site', 'same-site')
            .set('Cookie', cookie)
            .type('form').send({});
        expect(response.status).toBe(403);
        expect(response.get('Set-Cookie')).toBeUndefined();
        expectNoAuthActions();
    });

    it('rejects cross-site browser requests without an Origin', async () => {
        const response = await post(endpoint).set('Sec-Fetch-Site', 'cross-site');
        expect(response.status).toBe(403);
        expect(response.get('Set-Cookie')).toBeUndefined();
        expectNoAuthActions();
    });

    it('allows credentialed requests from the exact trusted origin', async () => {
        const response = await post(endpoint).set('Origin', trustedOrigin);
        expect(response.status).toBe(endpoint === 'register' ? 201 : endpoint === 'logout' ? 204 : 200);
        expect(response.get('Access-Control-Allow-Origin')).toBe(trustedOrigin);
        expect(response.get('Access-Control-Allow-Credentials')).toBe('true');
        expect(response.get('Set-Cookie')).toBeDefined();
        if (endpoint === 'refresh') expect(refresh).toHaveBeenCalledWith('a'.repeat(43));
        if (endpoint === 'logout') expect(logout).toHaveBeenCalledWith('a'.repeat(43));
    });

    it('preserves requests from clients without browser origin headers', async () => {
        const response = await post(endpoint);
        expect(response.status).toBe(endpoint === 'register' ? 201 : endpoint === 'logout' ? 204 : 200);
        expect(response.get('Access-Control-Allow-Origin')).toBeUndefined();
        expect(response.get('Access-Control-Allow-Credentials')).toBeUndefined();
    });
});

it.each([trustedOrigin, 'https://attacker.example', 'null'])('checks preflight origin %s', async origin => {
    const response = await request(app).options('/api/user/refresh')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization,idempotency-key');
    if (origin === trustedOrigin) {
        expect(response.status).toBe(204);
        expect(response.get('Access-Control-Allow-Origin')).toBe(trustedOrigin);
        expect(response.get('Access-Control-Allow-Credentials')).toBe('true');
        expect(response.get('Access-Control-Allow-Headers')).toBe('Authorization,Content-Type,Idempotency-key');
    } else {
        expect(response.status).toBe(403);
        expect(response.get('Access-Control-Allow-Origin')).toBeUndefined();
        expect(response.get('Access-Control-Allow-Credentials')).toBeUndefined();
    }
    expectNoAuthActions();
});
