import request from 'supertest';
import app from '../src/app.js';
import { cleanDB, resetDB } from '../src/utils/resetDB.js';
import { UserData, UserWithTokenAndAccount } from '../src/models/user/userInterfaces.js';
import { createUser } from './testHelper.js';
import { createTables } from '../src/utils/createTables.js';

type UserRole = 'user' | 'admin';

interface CreateUserBefore {
    name: string,
    email: string,
    password: string,
    role: UserRole,
}

interface ValidGetMyAccountCase {
    caseName: string,
    createUserBefore: CreateUserBefore,
}

interface InvalidGetMyAccountCase {
    caseName: string,
}

interface ValidGetUserAccountCase {
    caseName: string,
    usersToCreate: CreateUserBefore[],
    tokenIndex: number,
    userIdIndex: number,
}

interface InvalidGetUserAccountCase {
    caseName: string,
    usersToCreate?: CreateUserBefore[],
    tokenIndex: number,
    userIdIndex: number,
    expectedErrorCode: number,
}

interface ValidGetUserAccountCaseWithAccountId {
    caseName: string,
    usersToCreate: CreateUserBefore[],
    tokenIndex: number,
    accountIdIndex: number,
}

interface InvalidGetUserAccountCaseWithAccountId {
    caseName: string,
    usersToCreate?: CreateUserBefore[],
    tokenIndex: number,
    accountIdIndex: number,
    expectedErrorCode: number,
}

const prefix = '/api/account';


describe('accounts', () => {
    beforeAll(async() => {
        await createTables();
    });

    describe('GET /me', () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidGetMyAccountCase[] = [
            {
                caseName: 'Full info',
                createUserBefore: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'user',
                },
            },
        ];

        it.each(validTestCases)('should return user account', async({ createUserBefore }) => {
            const user: UserWithTokenAndAccount = await createUser(createUserBefore);

            const res = await request(app)
                .get(`${prefix}/me`)
                .set('Authorization', `Bearer ${user.token}`);

            expect(res.status).toBe(200);
            expect(res.body.account.balance).toBe(0);
        });

        const invalidTestCases: InvalidGetMyAccountCase[] = [
            {
                caseName: 'No token',
            },
        ];

        it.each(invalidTestCases)('Should not return the user account', async() => {
            const res = await request(app)
                .get(`${prefix}/me`);

            expect(res.status).toBe(401);
        });
    });

    describe('GET /:userId', () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidGetUserAccountCase[] = [
            {
                caseName: 'Get user 2 account using token from user 1',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                tokenIndex: 0,
                userIdIndex: 1,
            },
        ]

        it.each(validTestCases)('should successfully get user account $caseName', async({ usersToCreate, tokenIndex, userIdIndex }) => {
            const users: UserWithTokenAndAccount[] = [];

            for (let i = 0; i < usersToCreate.length; i++){
                users[i] = await createUser(usersToCreate[i]);
            }

            const token = users[tokenIndex].token;
            const userToGetAccount = users[userIdIndex].userId;

            const res = await request(app)
                .get(`${prefix}/user/${userToGetAccount}`)
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.account.balance).toBe(0);
            expect(res.body.account.userId).toBe(users[userIdIndex].userId);
        });

        const invalidTestCases: InvalidGetUserAccountCase[] = [
            {
                caseName: 'User does not exist',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                ],
                tokenIndex: 0,
                userIdIndex: -1,
                expectedErrorCode: 404,
            },
            {
                caseName: 'User does not have admin role',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                tokenIndex: 0,
                userIdIndex: 1,
                expectedErrorCode: 403,
            },
            {
                caseName: 'No token',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                ],
                tokenIndex: -1,
                userIdIndex: 0,
                expectedErrorCode: 401,
            },
        ];

        it.each(invalidTestCases)('should not return an account $caseName', async({
            usersToCreate,
            tokenIndex,
            userIdIndex,
            expectedErrorCode,
        }) => {
            const users: UserWithTokenAndAccount[] = [];

            if (usersToCreate){
                for (let i = 0; i < usersToCreate.length; i++){
                    users[i] = await createUser(usersToCreate[i]);
                }
            }

            const token: string | null = tokenIndex !== -1
            ? users[tokenIndex].token
            : null;

            const userId: string = userIdIndex !== -1
            ? users[userIdIndex].userId
            : 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

            let req = request(app).get(`${prefix}/user/${userId}`);

            if (token) req = req.set('Authorization', `Bearer ${token}`);

            const res = await req;

            expect(res.status).toBe(expectedErrorCode);
        });
    });

    describe('GET /:accountId', () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidGetUserAccountCaseWithAccountId[] = [
            {
                caseName: 'Get user 2 account using token from user 1',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                tokenIndex: 0,
                accountIdIndex: 1,
            },
        ]

        it.each(validTestCases)('should successfully get user account $caseName', async({ usersToCreate, tokenIndex, accountIdIndex }) => {
            const users: UserWithTokenAndAccount[] = [];

            for (let i = 0; i < usersToCreate.length; i++){
                users[i] = await createUser(usersToCreate[i]);
            }

            const token = users[tokenIndex].token;
            const accountId = users[accountIdIndex].account.accountId;

            const res = await request(app)
                .get(`${prefix}/account/${accountId}`)
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.account.balance).toBe(0);
            expect(res.body.account.accountId).toBe(users[accountIdIndex].account.accountId);
        });

        const invalidTestCases: InvalidGetUserAccountCaseWithAccountId[] = [
            {
                caseName: 'Account does not exist',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                ],
                tokenIndex: 0,
                accountIdIndex: -1,
                expectedErrorCode: 404,
            },
            {
                caseName: 'User does not have admin role',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                tokenIndex: 0,
                accountIdIndex: 1,
                expectedErrorCode: 403,
            },
            {
                caseName: 'No token',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'admin',
                    },
                ],
                tokenIndex: -1,
                accountIdIndex: 0,
                expectedErrorCode: 401,
            },
        ];

        it.each(invalidTestCases)('should not return an account $caseName', async({
            usersToCreate,
            tokenIndex,
            accountIdIndex,
            expectedErrorCode,
        }) => {
            const users: UserWithTokenAndAccount[] = [];

            if (usersToCreate){
                for (let i = 0; i < usersToCreate.length; i++){
                    users[i] = await createUser(usersToCreate[i]);
                }
            }

            const token: string | null = tokenIndex !== -1
            ? users[tokenIndex].token
            : null;

            const accountId: string = accountIdIndex !== -1
            ? users[accountIdIndex].account.accountId
            : 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

            let req = request(app).get(`${prefix}/account/${accountId}`);

            if (token) req = req.set('Authorization', `Bearer ${token}`);

            const res = await req;

            expect(res.status).toBe(expectedErrorCode);
        });
    });
});