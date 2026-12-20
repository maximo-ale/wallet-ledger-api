import request from 'supertest';
import app from '../src/app.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser } from './testHelper.js';
import { redis } from '../src/config/redis.js';
import pool from '../src/config/config.js';
import JWT from 'jsonwebtoken';
import { createHash } from 'node:crypto';
const prefix = `/api/user`;

type UserRole = 'user' | 'admin';

interface CreateUserBefore {
    name: string,
    email: string,
    password: string,
    role: UserRole,
}

interface ValidRegisterBody {
    name: string,
    email: string,
    password: string,
    role?: UserRole,
}

interface InvalidRegisterBody {
    name?: unknown,
    email?: unknown,
    password?: unknown,
    role?: unknown,
}

interface ValidRegisterCase {
    caseName: string,
    requests: ValidRegisterBody[],
    createUserBefore?: CreateUserBefore,
    validRequests: number,
    invalidRequests: number,
}

interface InvalidRegisterCase {
    caseName: string,
    requests: InvalidRegisterBody[],
    validRequests: number,
    invalidRequests: number,
}

interface ValidLoginCase {
    caseName: string,
    body: {
        name?: string,
        email?: string,
        password: string,
        
    },
    createUserBefore: CreateUserBefore,
    expected: number,
}

interface InvalidLoginCase {
    caseName: string,
    body?: {
        name?: string,
        email?: string,
        password?: string,
    },
    createUserBefore?: CreateUserBefore,
    expected: number,
}


describe("users", () => {
    beforeAll(async() => {
        await createTables();
    });
    
    describe("GET /all", () => {
        beforeEach(async() => {
            await cleanDB();
        });

        it('rejects requests without a token', async() => {
            const res = await request(app).get(`${prefix}/all`);

            expect(res.status).toBe(401);
            expect(res.body).not.toHaveProperty('allUsers');
        });

        it('rejects authenticated non-admin users', async() => {
            const user = await createUser({
                name: 'user1',
                email: 'user1@gmail.com',
                password: '123456',
                role: 'user',
            });

            const res = await request(app)
                .get(`${prefix}/all`)
                .set('Authorization', `Bearer ${user.token}`);

            expect(res.status).toBe(403);
            expect(res.body).not.toHaveProperty('allUsers');
        });

        it('returns only safe user fields to admins', async() => {
            const admin = await createUser({
                name: 'admin1',
                email: 'admin1@gmail.com',
                password: '123456',
                role: 'admin',
            });
            const user = await createUser({
                name: 'user1',
                email: 'user1@gmail.com',
                password: '123456',
                role: 'user',
            });

            const res = await request(app)
                .get(`${prefix}/all`)
                .set('Authorization', `Bearer ${admin.token}`);

            expect(res.status).toBe(200);
            expect(res.body.allUsers).toHaveLength(2);
            expect(res.body.allUsers).toEqual(expect.arrayContaining(
                [admin, user].map(({ userId, name, email, role }) => ({
                    userId, name, email, role,
                }))
            ));
        });
    });

    describe("POST /register", () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidRegisterCase[] = [
            {
                caseName: 'Supplying admin role still creates a user',
                requests: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                ],
                validRequests: 1,
                invalidRequests: 0,
            },
            {
                caseName: 'Full info but no role',
                requests: [
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                    },
                ],
                validRequests: 1,
                invalidRequests: 0,
            },
        ];
        
        it.each(validTestCases)('$caseName', async({
            requests,
            validRequests,
            invalidRequests,
        }) => {
            const reqs = [];

            for (let i = 0; i < requests.length; i++){
                reqs[i] = request(app)
                    .post(`${prefix}/register`)
                    .send(requests[i]);
            }

            const responses = await Promise.all(reqs);

            const valid = responses.filter(res => res.status === 201);
            const invalid = responses.filter(res => res.status !== 201);

            expect(valid.length).toBe(validRequests);
            expect(invalid.length).toBe(invalidRequests);

            for (let i = 0; i < requests.length; i++){
                expect(responses[i].body.role).toBe('user');

                const storedUser = await pool.query(`
                    SELECT role FROM users WHERE id = $1`
                , [responses[i].body.userId]);

                expect(storedUser.rows[0].role).toBe('user');
                const claims = JWT.verify(responses[i].body.token, process.env.JWT_SECRET!) as JWT.JwtPayload;
                expect(claims).toMatchObject({ userId: responses[i].body.userId, role: 'user' });
                expect(claims.exp! - claims.iat!).toBe(15 * 60);
                const cookie = responses[i].get('Set-Cookie')![0];
                const refreshToken = cookie.split(';')[0].split('=')[1];
                const stored = await pool.query('SELECT * FROM refresh_token_sessions WHERE token_hash = $1', [
                    createHash('sha256').update(refreshToken).digest('hex'),
                ]);
                expect(stored.rows).toHaveLength(1);
                expect(stored.rows[0]).toMatchObject({
                    user_id: responses[i].body.userId, family_id: claims.familyId,
                    consumed_at: null, revoked_at: null,
                });
                expect(stored.rows[0].expires_at.getTime()).toBeGreaterThan(Date.now());
                expect(cookie).toContain(`Expires=${stored.rows[0].expires_at.toUTCString()}`);
                expect(cookie).toContain('HttpOnly');
                expect(cookie).toContain('SameSite=Strict');
                expect(cookie).toContain('Path=/api/user');
                expect(responses[i].body).not.toHaveProperty('refreshToken');
                expect(responses[i].body).not.toHaveProperty('refreshTokenExpiresAt');
                expect(responses[i].text).not.toContain(refreshToken);
                expect(responses[i].body.account.balance).toBe(0);
                const refreshed = await request(app).post(`${prefix}/refresh`).set('Cookie', cookie.split(';')[0]);
                expect(refreshed.status).toBe(200);
                expect(JWT.verify(refreshed.body, process.env.JWT_SECRET!)).toMatchObject({
                    userId: responses[i].body.userId, familyId: claims.familyId, role: 'user',
                });
            }
        });

        it('rolls back the user, account, and session if access token generation fails', async () => {
            const secret = process.env.JWT_SECRET;
            try {
                delete process.env.JWT_SECRET;
                const res = await request(app).post(`${prefix}/register`).send({
                    name: 'user1', email: 'user1@gmail.com', password: '123456',
                });
                expect(res.status).toBe(500);
                expect(res.get('Set-Cookie')).toBeUndefined();
                for (const table of ['users', 'accounts', 'refresh_token_sessions']) {
                    expect((await pool.query(`SELECT * FROM ${table}`)).rows).toHaveLength(0);
                }
            } finally {
                if (secret !== undefined) process.env.JWT_SECRET = secret;
            }
        });
        
        const invalidTestCases: InvalidRegisterCase[] = [
            {
                caseName: 'Invalid email',
                requests: [
                    {
                        name: 'user1',
                        email: 'email.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                validRequests: 0,
                invalidRequests: 1,
            },
            {
                caseName: 'Invalid password (too short)',
                requests: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '1',
                    },
                ],
                validRequests: 0,
                invalidRequests: 1,
            },
            {
                caseName: 'No name provided',
                requests: [
                    {
                    email: 'user@gmail.com',
                    password: '123456',
                    },
                ],
                validRequests: 0,
                invalidRequests: 1,
            },
            {
                caseName: 'Duplicate key error',
                requests: Array.from({ length: 2 }, () => {
                    return {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                    }
                }),
                validRequests: 1,
                invalidRequests: 1,
            },
        ];

        it.each(invalidTestCases)('$caseName', async({
            requests,
            validRequests,
            invalidRequests
        }) => {
            const reqs = [];

            for (let i = 0; i < requests.length; i++){
                reqs[i] = request(app)
                    .post(`${prefix}/register`)
                    .send(requests[i]);
            }

            const responses = await Promise.all(reqs);

            const valid = responses.filter(res => res.status === 201);
            const invalid = responses.filter(res => res.status !== 201);

            expect(valid).toHaveLength(validRequests);
            expect(invalid).toHaveLength(invalidRequests);
        });
    });
    

    describe("POST /login", () => {
        beforeEach(async() => {
            await cleanDB(); 
        });

        it.each(['name', 'email'] as const)('rejects a deleted user logging in by %s', async field => {
            const user = await createUser({
                name: 'deleted-user', email: 'deleted@example.com', password: '123456', role: 'user',
            }, undefined, false);
            await pool.query('UPDATE users SET deleted_at = NOW() WHERE id = $1', [user.userId]);

            const res = await request(app).post(`${prefix}/login`).send({
                nameOrEmail: user[field], password: '123456',
            });

            expect(res.status).toBe(400);
            expect(res.body.message).toBe('Invalid credentials');
            expect(res.get('Set-Cookie')).toBeUndefined();
            expect((await pool.query('SELECT * FROM refresh_token_sessions')).rows).toHaveLength(0);
        });

        const validTestCases: ValidLoginCase[] = [
            {
                caseName: 'Successful login by name',
                createUserBefore: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'user',
                },
                body: {
                    name: 'user1',
                    password: '123456',
                },
                expected: 200,
            },
            {
                caseName: 'Successful login by email',
                createUserBefore: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'user',
                },
                body: {
                    email: 'user1@gmail.com',
                    password: '123456',
                },
                expected: 200,
            }
        ];

        it.each(validTestCases)('$caseName', async({ body, createUserBefore, expected }) => {
            const user = await createUser(createUserBefore, undefined, false);

            const { name, email } = body;

            let nameOrEmail: string | undefined;

            if (name || email){
                nameOrEmail = name ? name : email; 
            }

            const res = await request(app)
                .post(`${prefix}/login`)
                .send({...body, nameOrEmail})

            expect(res.status).toBe(expected);
            expect(typeof res.body).toBe('string');
            const claims = JWT.verify(res.body, process.env.JWT_SECRET!) as JWT.JwtPayload;
            expect(claims).toMatchObject({
                userId: user.userId, role: createUserBefore.role,
            });
            expect(claims.exp! - claims.iat!).toBe(15 * 60);
            const [cookie] = res.get('Set-Cookie')!;
            const refreshToken = cookie.split(';')[0].split('=')[1];
            expect(refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
            expect(cookie).toContain('HttpOnly');
            expect(cookie).toContain('SameSite=Strict');
            expect(cookie).toContain('Path=/api/user');
            expect(cookie).not.toContain('Domain=');
            const stored = await pool.query('SELECT * FROM refresh_token_sessions');
            expect(stored.rows).toHaveLength(1);
            expect(stored.rows[0]).toMatchObject({
                user_id: user.userId,
                family_id: claims.familyId,
                token_hash: createHash('sha256').update(refreshToken).digest('hex'),
                consumed_at: null,
                revoked_at: null,
            });
            expect(stored.rows[0].expires_at.getTime()).toBeGreaterThan(Date.now());
            expect(cookie).toContain(`Expires=${stored.rows[0].expires_at.toUTCString()}`);
            expect(JSON.stringify(stored.rows)).not.toContain(refreshToken);
            expect(res.text).not.toContain(refreshToken);
        });

        const invalidTestCases: InvalidLoginCase[] = [
            {
                caseName: 'Wrong password',
                createUserBefore: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'user',
                },
                body: {
                    name: 'user1',
                    password: '12345',
                },
                expected: 400,
            },
            {
                caseName: 'User does not exist',
                body: {
                    name: 'user1',
                    password: '12345',
                },
                expected: 400,
            },
        ];

        it.each(invalidTestCases)('$caseName', async({ body, createUserBefore, expected}) => {
            if (createUserBefore) await createUser(createUserBefore, undefined, false);

            let name, email;

            if (body){
                name = body.name;
                email = body.email;
            }

            let nameOrEmail: string | undefined;
            if (name || email){
                nameOrEmail = name ? name : email; 
            }

            const res = await request(app)
                .post(`${prefix}/login`)
                .send({...body, nameOrEmail});

            expect(res.status).toBe(expected);
            expect(res.get('Set-Cookie')).toBeUndefined();
            expect((await pool.query('SELECT * FROM refresh_token_sessions')).rows).toHaveLength(0);
        })
    });
});
