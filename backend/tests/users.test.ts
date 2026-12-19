import request from 'supertest';
import app from '../src/app.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser } from './testHelper.js';
import { redis } from '../src/config/redis.js';
import pool from '../src/config/config.js';
import JWT from 'jsonwebtoken';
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
                expect(JWT.verify(responses[i].body.token, process.env.JWT_SECRET!)).toMatchObject({ role: 'user' });
                expect(responses[i].body.account.balance).toBe(0);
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
            await createUser(createUserBefore);

            const { name, email } = body;

            let nameOrEmail: string | undefined;

            if (name || email){
                nameOrEmail = name ? name : email; 
            }

            const res = await request(app)
                .post(`${prefix}/login`)
                .send({...body, nameOrEmail})

            expect(res.status).toBe(expected);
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
            if (createUserBefore) await createUser(createUserBefore);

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
        })
    });
});
