import request from 'supertest';
import app from '../src/app.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createTables } from '../src/utils/createTables.js';
import { createUser, getAccountById, getAllIdempotencyKeys, getAllTransactions } from './testHelper.js';
import { UserData, UserWithTokenAndAccount } from '../src/models/user/userInterfaces.js';
import { AccountData } from '../src/models/accounts/accountInterface.js';
import { TransactionData } from '../src/models/transactions/transactionInterface.js';
import { withTransaction } from '../src/db/transactionManager.js';
import { PoolClient } from 'pg';
import pool from '../src/config/config.js';
import * as accountRepository from '../src/models/accounts/accountRepository.js'; 
import * as transactionService from '../src/models/transactions/transactionService.js'; 

type UserRole = 'user' | 'admin';

interface CreateUserBefore {
    name: string,
    email: string,
    password: string,
    role: UserRole,
    initialBalance?: number,
}

interface DepositRequest {
    amount: number,
    idempotencyKey: string,
}

interface InvalidDepositRequest {
    amount: unknown,
    idempotencyKey: string,
    expected?: number,
}

interface ValidTransferenceRequest {
    fromIndex: number,
    toIndex: number,
    amount: number,
    idempotencyKey: string,
}

interface InvalidTransferenceRequest {
    fromIndex: number,
    toIndex: number,
    amount: unknown,
    idempotencyKey?: string,
    expected: number,
}


interface ValidUser extends CreateUserBefore {
    expectedBalanceAfterTransaction: number,
}

interface ValidDeposit {
    caseName: string,
    userToCreate: CreateUserBefore,
    requests: DepositRequest[],
    expectedBalance: number,
}

interface InvalidDeposit {
    caseName: string,
    userToCreate?: CreateUserBefore,
    requests: InvalidDepositRequest[],
    expectedStatuses: Record<number, number>
}

interface ValidTransference {
    caseName: string,
    usersToCreate: ValidUser[],
    requests: ValidTransferenceRequest[],
    validRequests: number,
    invalidRequests: number,
}

interface InvalidTransference {
    caseName: string,
    usersToCreate?: CreateUserBefore[],
    requests: InvalidTransferenceRequest[],
}

const prefix = '/api/transaction';

describe('transactions', () => {
    beforeAll(async() => {
        await createTables();
    });

    describe('POST /deposit', () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidDeposit[] = [
            {
                caseName: 'Deposit 500',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: Array.from({ length: 2 }, (_, i) => ({
                    amount: 250,
                    idempotencyKey: `key-${i}`,
                })),
                expectedBalance: 500,
            },
            {
                caseName: 'Deposit 1000',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: Array.from({ length: 10 }, (_, i) => ({
                    amount: 100,
                    idempotencyKey: `key-${i}`,
                })),
                expectedBalance: 1000,
            },
            {
                caseName: '2 deposits with same idempotency key: only one deposit should be done',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: Array.from({ length: 2 }, () => ({
                    amount: 100,
                    idempotencyKey: 'id-key',
                })),
                expectedBalance: 100,
            },
        ];

        it.each(validTestCases)('$caseName', async({
            userToCreate,
            requests,
            expectedBalance,
        }) => {
            const user: UserWithTokenAndAccount = await createUser(userToCreate);
            const req = [];

            for (let i = 0; i < requests.length; i++){
                req[i] = request(app)
                    .post(`${prefix}/deposit`)
                    .set('Authorization', `Bearer ${user.token}`)
                    .send({ amount: requests[i].amount});

                const idempotencyKey = requests[i].idempotencyKey;
                
                if (idempotencyKey){
                    req[i] = req[i].set('Idempotency-key', `${idempotencyKey}`);
                }
            }

            const responses = await Promise.all(req);
            const successfulRequests = requests.filter((_, i) => responses[i].status === 201);
            
            const usedKeys = new Set<string>();
            const uniqueRequests = successfulRequests.filter(req => {
                if (usedKeys.has(req.idempotencyKey)){
                    return false;
                }

                usedKeys.add(req.idempotencyKey);

                return true;
            });

            const expectedTransactions = uniqueRequests.map(req => ({
                fromAccountId: null,
                toAccountId: user.account.accountId,
                amount: req.amount,
                type: 'deposit',
                status: 'success'
            }));

            const account: AccountData | null = await getAccountById(user.account.accountId);
            
            if (!account){
                throw new Error('Account not found');
            }

            for (let res of responses){
                expect(res.status).toBe(201);
            }

            expect(Number(account.balance)).toBe(expectedBalance);

            const transactions: TransactionData[] = await getAllTransactions();

            const actualTransactions = transactions.map(transaction => ({
                fromAccountId: transaction.fromAccountId,
                toAccountId: transaction.toAccountId,
                amount: transaction.amount,
                type: transaction.type,
                status: transaction.status,
            }));

            const expected = expectedTransactions.map(
                transaction => JSON.stringify(transaction)
            ).sort();

            const actual = actualTransactions.map(
                transaction => JSON.stringify(transaction),
            ).sort();

            expect(actual).toEqual(expected);
        });

        const invalidTestCases: InvalidDeposit[] = [
            {
                caseName: 'Negative amount',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: [
                    {
                        amount: -30,
                        idempotencyKey: 'key-abc',
                        expected: 400,
                    },
                ],
                expectedStatuses: { 400: 1 }
            },
            {
                caseName: 'Amount 0',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: [
                    {
                        amount: 0,
                        idempotencyKey: 'key-abc',
                        expected: 400,
                    },
                ],
                expectedStatuses: { 400: 1 }
            },
            {
                caseName: 'Invalid type',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: [
                    {
                        amount: true,
                        idempotencyKey: 'key-abc',
                        expected: 400,
                    },
                ],
                expectedStatuses: { 400: 1 }
            },
            {
                caseName: 'Different requests with the same key',
                userToCreate: {
                    name: 'user1',
                    email: 'user1@gmail.com',
                    password: '123456',
                    role: 'admin',
                },
                requests: [
                    {
                        amount: 30,
                        idempotencyKey: 'key-abc',
                    },
                    {
                        amount: 40,
                        idempotencyKey: 'key-abc',
                    },
                ],
                expectedStatuses: { 201: 1, 409: 1 }
            },
            {
                caseName: 'No token',
                requests: [
                    {
                        amount: 100,
                        idempotencyKey: 'key-abc',
                        expected: 401,
                    }
                ],
                expectedStatuses: { 401: 1 }
            }
        ];

        
        it.each(invalidTestCases)('$caseName', async({ userToCreate, requests, expectedStatuses }) => {
            let user: UserWithTokenAndAccount | null = null;

            const reqs = [];
            const length = requests.length;
            
            if (userToCreate) user = await createUser(userToCreate, userToCreate.initialBalance);

            for (let i = 0; i < length; i++){
                reqs[i] = request(app)
                    .post(`${prefix}/deposit`)
                    .set('Idempotency-key', requests[i].idempotencyKey);

                if (user){
                    reqs[i] = reqs[i].set('Authorization', `Bearer ${user.token}`);
                }

                reqs[i].send({ amount: requests[i].amount });
            }
            
            const responses = await Promise.all(reqs);
            const successfulRequests = requests.filter((_, i) => responses[i].status === 201);
            
            const usedKeys = new Set<string>();
            const uniqueRequests = successfulRequests.filter(req => {
                if (usedKeys.has(req.idempotencyKey)){
                    return false;
                }

                usedKeys.add(req.idempotencyKey);

                return true;
            });

            const expectedTransactions = uniqueRequests.map(req => ({
                fromAccountId: null,
                toAccountId: user?.account.accountId,
                amount: req.amount,
                type: 'deposit',
                status: 'success'
            }));

            const actualStatuses: Record<number, number> = {};

            for (let i = 0; i < responses.length; i++){
                const status = responses[i].status;

                actualStatuses[status] = (actualStatuses[status] ?? 0) + 1;
            }

            expect(actualStatuses).toEqual(expectedStatuses);
            
            if (user){
                const account = await getAccountById(user.account.accountId);
                let addedAmount = 0;

                for (const req of uniqueRequests){
                    if (typeof req.amount !== 'number'){
                        throw new Error('Unexpected successful deposit');
                    }

                    addedAmount += req.amount;
                }

                expect(user.account.balance + addedAmount).toBe(account?.balance);
            }
            
            for (let i = 0; i < length; i++){
                if (requests[i].expected) expect(responses[i].status).toBe(requests[i].expected);
            }

            const transactions: TransactionData[] = await getAllTransactions();

            const actualTransactions = transactions.map(transaction => ({
                fromAccountId: transaction.fromAccountId,
                toAccountId: transaction.toAccountId,
                amount: transaction.amount,
                type: transaction.type,
                status: transaction.status,
            }));

            const expected = expectedTransactions.map(
                transaction => JSON.stringify(transaction)
            ).sort();

            const actual = actualTransactions.map(
                transaction => JSON.stringify(transaction),
            ).sort();

            expect(actual).toEqual(expected);
        });
    });
    
    describe('POST /transfer', () => {
        beforeEach(async() => {
            await cleanDB();
        });

        const validTestCases: ValidTransference[] = [
            {
                caseName: 'Valid transference 1',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 500,
                        expectedBalanceAfterTransaction: 200,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 400,
                        expectedBalanceAfterTransaction: 700,
                    },
                ],
                requests: [
                    {
                        fromIndex: 0,
                        toIndex: 1,
                        amount: 200,
                        idempotencyKey: 'key-abc',
                    },
                    {
                        fromIndex: 0,
                        toIndex: 1,
                        amount: 100,
                        idempotencyKey: 'key-cde',
                    },
                ],
                validRequests: 2,
                invalidRequests: 0,
            },
            {
                caseName: 'Valid transference 2',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 1200,
                        expectedBalanceAfterTransaction: 200,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 400,
                        expectedBalanceAfterTransaction: 1400,
                    },
                ],
                requests: Array.from({ length: 10}, (_, i) => {
                    return {
                        fromIndex: 0,
                        toIndex: 1,
                        amount: 100,
                        idempotencyKey: `key-${i}`,
                    }
                }),
                validRequests: 10,
                invalidRequests: 0,
            },
            {
                caseName: 'Many transferences, only one should be done',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 100,
                        expectedBalanceAfterTransaction: 0,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 0,
                        expectedBalanceAfterTransaction: 100,
                    },
                ],
                requests: [
                    {
                        amount: 100,
                        fromIndex: 0,
                        toIndex: 1,
                        idempotencyKey: 'key-abc',
                    },
                    ...Array.from({ length: 10 }, (_, i) => {
                        return {
                            amount: 100,
                            fromIndex: 0,
                            toIndex: 1,
                            expected: 400,
                            idempotencyKey: `key-${i}`,
                        }
                    }),
                ],
                validRequests: 1,
                invalidRequests: 10,
            },
            {
                caseName: 'Deadlocks should not occur',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 500,
                        expectedBalanceAfterTransaction: 500,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 400,
                        expectedBalanceAfterTransaction: 400,
                    },
                ],
                requests: [
                    ...Array.from({ length: 3 }, (_, i) => {
                        return {
                            amount: 100,
                            fromIndex: 0,
                            toIndex: 1,
                            idempotencyKey: `key-${i}`,
                        }
                    }),
                    ...Array.from({ length: 3 }, (_, i) => {
                        return {
                            amount: 100,
                            fromIndex: 1,
                            toIndex: 0,
                            idempotencyKey: `key-${i}`,
                        }
                    }),
                ],
                validRequests: 6,
                invalidRequests: 0,
            },
        ]

        it.each(validTestCases)('$caseName', async({
            usersToCreate,
            requests,
            validRequests,
            invalidRequests,
        }) => {
            const users: UserWithTokenAndAccount[] = [];
            const reqs = [];
            let totalBefore = 0;
            let totalAfter = 0;

            // Create test users
            for (let i = 0; i < usersToCreate.length; i++){
                const { name, email, password, role, initialBalance } = usersToCreate[i];
                users[i] = await createUser({
                    name,
                    email,
                    password,
                    role,
                }, initialBalance);

                totalBefore += initialBalance ? initialBalance : 0;
            }

            // Set requests
            for (let i = 0; i < requests.length; i++){
                const token: string = users[requests[i].fromIndex].token;
                const toAccountId: string = users[requests[i].toIndex].account.accountId;
                const amount: number = requests[i].amount;

                reqs[i] = request(app)
                    .post(`${prefix}/transfer/${toAccountId}`)
                    .set('Authorization', `Bearer ${token}`)
                    .set('Idempotency-key', `${requests[i].idempotencyKey}`)
                    .send({ amount });
            }

            const responses = await Promise.all(reqs);

            const successfulRequests = requests.filter((_, i) => responses[i].status === 201);

            const expectedTransactions = successfulRequests.map(req => ({
                fromAccountId: users[req.fromIndex].account.accountId,
                toAccountId: users[req.toIndex].account.accountId,
                amount: req.amount,
                type: 'transference',
                status: 'success'
            }));

            const valid = responses.filter(res => res.status === 201);
            const invalid = responses.filter(res => res.status === 400);

            expect(valid.length + invalid.length).toBe(responses.length);

            expect(valid).toHaveLength(validRequests);
            expect(invalid).toHaveLength(invalidRequests);

            for (let i = 0; i < users.length; i++){
                const account: AccountData | null = await getAccountById(users[i].account.accountId);

                expect(account).toBeTruthy();

                if (account){
                    expect(account.balance).toBe(usersToCreate[i].expectedBalanceAfterTransaction);
                    totalAfter += account.balance;
                }
            }

            const transactions: TransactionData[] = await getAllTransactions();

            expect(transactions.length).toBe(validRequests);
            expect(totalBefore).toBe(totalAfter);

            const actualTransactions = transactions.map(transaction => ({
                fromAccountId: transaction.fromAccountId,
                toAccountId: transaction.toAccountId,
                amount: transaction.amount,
                type: transaction.type,
                status: transaction.status,
            }));

            const expected = expectedTransactions.map(
                transaction => JSON.stringify(transaction)
            ).sort();

            const actual = actualTransactions.map(
                transaction => JSON.stringify(transaction),
            ).sort();

            expect(actual).toEqual(expected);
        });

        const invalidTestCases: InvalidTransference[] = [
            {
                caseName: 'Negative amount',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 1000,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                    },
                ],
                requests: [
                    {
                        amount: -100,
                        fromIndex: 0,
                        toIndex: 1,
                        expected: 400,
                        idempotencyKey: 'key-abc',
                    },
                ],
            },
            {
                caseName: 'Transference to the same user',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 500,
                    },
                ],
                requests: [
                    {
                        amount: 300,
                        fromIndex: 0,
                        toIndex: 0,
                        expected: 400,
                        idempotencyKey: 'key-abc',
                    },
                ],
            },
            {
                caseName: 'Invalid type',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 200,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 100,
                    },
                ],
                requests: [
                    {
                        amount: 'Number',
                        fromIndex: 0,
                        toIndex: 1,
                        expected: 400,
                        idempotencyKey: 'key-abc',
                    },
                ],
            },
            {
                caseName: 'No token',
                requests: [
                    {
                        amount: 300,
                        fromIndex: -1,
                        toIndex: -1,
                        expected: 401,
                        idempotencyKey: 'key-abc',
                    },
                ],
            },
            {
                caseName: 'Account does not exist',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 500,
                    },
                ],
                requests: [
                    {
                        amount: 300,
                        fromIndex: 0,
                        toIndex: -1,
                        expected: 404,
                        idempotencyKey: 'key-abc',
                    },
                ],
            },
            {
                caseName: 'No idempotency key',
                usersToCreate: [
                    {
                        name: 'user1',
                        email: 'user1@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 500,
                    },
                    {
                        name: 'user2',
                        email: 'user2@gmail.com',
                        password: '123456',
                        role: 'user',
                        initialBalance: 300,
                    },
                ],
                requests: [
                    {
                        amount: 300,
                        fromIndex: 0,
                        toIndex: 1,
                        expected: 400,
                    },
                ],
            },
        ]

        it.each(invalidTestCases)('$caseName', async({
            usersToCreate,
            requests,
        }) => {
            const users: UserWithTokenAndAccount[] = [];
            const reqs = [];

            if (usersToCreate){
                for (let i = 0; i < usersToCreate.length; i++){
                    users[i] = await createUser(usersToCreate[i], usersToCreate[i].initialBalance);
                }
            }

            for (let i = 0; i < requests.length; i++){
                const amount: unknown = requests[i].amount;
                const idempotencyKey: string | undefined = requests[i].idempotencyKey;

                const token: string | null = requests[i].fromIndex !== -1
                    ? users[requests[i].fromIndex].token
                    : null;
    
                const accountId: string = requests[i].toIndex !== -1
                    ? users[requests[i].toIndex].account.accountId
                    : 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

                reqs[i] = request(app)
                    .post(`${prefix}/transfer/${accountId}`);

                if (token){
                    reqs[i] = reqs[i].set('Authorization', `Bearer ${token}`);
                }

                if (idempotencyKey){
                    reqs[i] = reqs[i].set('Idempotency-key', `${idempotencyKey}`);
                }

                reqs[i] = reqs[i].send({ amount });
            }

            const responses = await Promise.all(reqs);

            for (let i = 0; i < responses.length; i++){
                expect(responses[i].status).toBe(requests[i].expected);
            }

            for (let i = 0; i < users.length; i++){
                const currentAccount = await getAccountById(users[i].account.accountId);

                expect(currentAccount?.balance).toBe(users[i].account.balance);
            }

            const transactions: TransactionData[] = await getAllTransactions();

            expect(transactions.length).toBe(0);
        });

        it('should execute identical transfers with the same idempotency key only once', async() => {
            const userA: UserWithTokenAndAccount = await createUser({
                name: 'userA',
                email: 'emailA@gmail.com',
                password: 'passwordA',
                role: 'user',
            }, 300);

            const userB: UserWithTokenAndAccount = await createUser({
                name: 'userB',
                email: 'emailB@gmail.com',
                password: 'passwordB',
                role: 'user',
            }, 200);

            const firstResponse = await request(app)
                .post(`${prefix}/transfer/${userB.account.accountId}`)
                .send({ amount: 50 })
                .set(`Authorization`, `Bearer ${userA.token}`)
                .set(`Idempotency-key`, `key-abc`)

            const secondResponse = await request(app)
                .post(`${prefix}/transfer/${userB.account.accountId}`)
                .send({ amount: 50 })
                .set(`Authorization`, `Bearer ${userA.token}`)
                .set(`Idempotency-key`, `key-abc`)

            expect(firstResponse.status).toBe(201);
            expect(secondResponse.status).toBe(201);

            const allTransactions: TransactionData[] = await getAllTransactions();

            expect(allTransactions).toHaveLength(1);
            expect(firstResponse.body.transaction.transactionId).toBe(
                allTransactions[0].transactionId
            );

            expect(secondResponse.body.transaction.transactionId).toBe(
                allTransactions[0].transactionId
            );

            expect(allTransactions[0].fromAccountId).toBe(userA.account.accountId);
            expect(allTransactions[0].toAccountId).toBe(userB.account.accountId);
            expect(allTransactions[0].amount).toBe(50);

            const accountA = await getAccountById(userA.account.accountId);
            const accountB = await getAccountById(userB.account.accountId);

            expect(accountA?.balance).toBe(250);
            expect(accountB?.balance).toBe(250);
        });

        it('should reject transfers with the same idempotency key and different recipients', async () => {
            const userA: UserWithTokenAndAccount = await createUser({
                name: 'userA',
                email: 'emailA@gmail.com',
                password: 'passwordA',
                role: 'user',
            }, 300);

            const userB: UserWithTokenAndAccount = await createUser({
                name: 'userB',
                email: 'emailB@gmail.com',
                password: 'passwordB',
                role: 'user',
            }, 200);

            const userC: UserWithTokenAndAccount = await createUser({
                name: 'userc',
                email: 'emailc@gmail.com',
                password: 'passwordc',
                role: 'user',
            }, 100);

            const firstResponse = await request(app)
                .post(`${prefix}/transfer/${userB.account.accountId}`)
                .send({ amount: 50 })
                .set(`Authorization`, `Bearer ${userA.token}`)
                .set(`Idempotency-key`, `key-abc`)

            const secondResponse = await request(app)
                .post(`${prefix}/transfer/${userC.account.accountId}`)
                .send({ amount: 50 })
                .set(`Authorization`, `Bearer ${userA.token}`)
                .set(`Idempotency-key`, `key-abc`)

            expect(firstResponse.status).toBe(201);
            expect(secondResponse.status).toBe(409);

            const allTransactions: TransactionData[] = await getAllTransactions();

            expect(allTransactions).toHaveLength(1);

            expect(allTransactions[0].fromAccountId).toBe(userA.account.accountId);
            expect(allTransactions[0].toAccountId).toBe(userB.account.accountId);
            expect(allTransactions[0].amount).toBe(50);

            const accountA = await getAccountById(userA.account.accountId);
            const accountB = await getAccountById(userB.account.accountId);
            const accountC = await getAccountById(userC.account.accountId);

            expect(accountA?.balance).toBe(250);
            expect(accountB?.balance).toBe(250);
            expect(accountC?.balance).toBe(100);
        });
    });

    describe('Transaction rollback', () => {
        beforeEach(async () => {
            await cleanDB();
        });

        it('should roll back balance changes when a transaction fails', async () => {
            const userA: UserWithTokenAndAccount = await createUser({
                    name: 'userA',
                    email: 'emailA@gmail.com',
                    password: 'passwordA',
                    role: 'user',
                }, 300);

            const forcedError = new Error('Forced error');
            
            await expect(
                withTransaction(async(client: PoolClient) => {
                    const updatedAccount = await accountRepository.addBalanceToAccount(client, userA.account.accountId, 100);

                    expect(updatedAccount.balance).toBe(400);

                    throw forcedError;
                })
            ).rejects.toBe(forcedError);

            const accountAfterRollback = await getAccountById(userA.account.accountId);

            expect(accountAfterRollback?.balance).toBe(300);
        });

        it('should roll back all transfer changes when idempotency completion fails', async () => {
            const userA: UserWithTokenAndAccount = await createUser({
                name: 'userA',
                email: 'emailA@gmail.com',
                password: 'passwordA',
                role: 'user',
            }, 300);

            const userB: UserWithTokenAndAccount = await createUser({
                name: 'userB',
                email: 'emailB@gmail.com',
                password: 'passwordB',
                role: 'user',
            }, 200);

            await pool.query(`
                ALTER TABLE idempotency_keys
                ADD CONSTRAINT test_force_idempotency_failure
                CHECK(status <> 'completed'); 
            `);

            try {
                await expect(transactionService.transfer({
                    userId: userA.userId,
                    toAccountId: userB.account.accountId,
                    amount: 50,
                    key: 'key-abc',
                })).rejects.toMatchObject({
                    code: '23514',
                    constraint: 'test_force_idempotency_failure',
                });

                const accountA = await getAccountById(userA.account.accountId);
                const accountB = await getAccountById(userB.account.accountId);

                expect (accountA?.balance).toBe(userA.account.balance);
                expect (accountB?.balance).toBe(userB.account.balance);

                const allTransactions = await getAllTransactions();
                const allIdempotencyKeys = await getAllIdempotencyKeys();

                expect(allTransactions).toHaveLength(0);
                expect(allIdempotencyKeys).toHaveLength(0);
            } finally {
                await pool.query(`
                    ALTER TABLE idempotency_keys
                    DROP CONSTRAINT test_force_idempotency_failure;    
                `);
            }

            await expect(transactionService.transfer({
                userId: userA.userId,
                toAccountId: userB.account.accountId,
                amount: 50,
                key: 'key-abc',
            })).resolves.toBeDefined();

            const accountA = await getAccountById(userA.account.accountId);
            const accountB = await getAccountById(userB.account.accountId);

            expect (accountA?.balance).toBe(userA.account.balance - 50);
            expect (accountB?.balance).toBe(userB.account.balance + 50);

            const allTransactions = await getAllTransactions();
            const allIdempotencyKeys = await getAllIdempotencyKeys();

            expect(allTransactions).toHaveLength(1);
            expect(allIdempotencyKeys).toHaveLength(1);

            expect(allIdempotencyKeys[0].status).toBe('completed');
        });
    });
});