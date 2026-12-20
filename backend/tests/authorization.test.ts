import request from 'supertest';
import app from '../src/app.js';
import pool from '../src/config/config.js';
import type { UserWithTokenAndAccount } from '../src/models/user/userInterfaces.js';
import type { TransactionData } from '../src/models/transactions/transactionInterface.js';
import { transfer } from '../src/models/transactions/transactionService.js';
import { createTables } from '../src/utils/createTables.js';
import { cleanDB } from '../src/utils/resetDB.js';
import { createUser, getAccountById, getAllIdempotencyKeys, getAllTransactions } from './testHelper.js';

type Actor = 'anonymous' | 'user' | 'admin';

interface PrivilegedRouteCase {
    caseName: string,
    method: 'get' | 'delete',
    route: string,
    actor: Actor,
    expected: number,
    expectedMessage?: string,
}

interface HistoryAccessCase {
    caseName: string,
    route: string,
    expected: number,
    expectedMessage: string,
}

interface TransferOwnershipCase {
    caseName: string,
    actor: Actor,
    amount: number,
    expected: number,
    expectedSenderBalance: number,
    expectedRecipientBalance: number,
    expectedTransactions: number,
    expectedMessage?: string,
}

describe('authorization regression', () => {
    let user: UserWithTokenAndAccount;
    let other: UserWithTokenAndAccount;
    let admin: UserWithTokenAndAccount;

    beforeAll(createTables);
    beforeEach(async () => {
        await cleanDB();
        user = await createUser({ name: 'user', email: 'user@example.com', password: '123456', role: 'user' }, 100);
        other = await createUser({ name: 'other', email: 'other@example.com', password: '123456', role: 'user' }, 500);
        admin = await createUser({ name: 'admin', email: 'admin@example.com', password: '123456', role: 'admin' }, 100);
    });

    describe('privileged routes', () => {
        const testCases: PrivilegedRouteCase[] = [
            {
                caseName: 'Anonymous cannot list users',
                method: 'get',
                route: '/api/user/all',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot list users',
                method: 'get',
                route: '/api/user/all',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can list users',
                method: 'get',
                route: '/api/user/all',
                actor: 'admin',
                expected: 200,
            },
            {
                caseName: 'Anonymous cannot delete another user',
                method: 'delete',
                route: '/api/user/:userId',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot delete another user',
                method: 'delete',
                route: '/api/user/:userId',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can delete another user',
                method: 'delete',
                route: '/api/user/:userId',
                actor: 'admin',
                expected: 200,
            },
            {
                caseName: 'Anonymous cannot look up an account by user ID',
                method: 'get',
                route: '/api/account/user/:userId',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot look up another account by user ID',
                method: 'get',
                route: '/api/account/user/:userId',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can look up another account by user ID',
                method: 'get',
                route: '/api/account/user/:userId',
                actor: 'admin',
                expected: 200,
            },
            {
                caseName: 'Anonymous cannot look up an account by account ID',
                method: 'get',
                route: '/api/account/account/:accountId',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot look up another account by account ID',
                method: 'get',
                route: '/api/account/account/:accountId',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can look up another account by account ID',
                method: 'get',
                route: '/api/account/account/:accountId',
                actor: 'admin',
                expected: 200,
            },
            {
                caseName: 'Anonymous cannot read account outgoing history',
                method: 'get',
                route: '/api/transaction/outgoing/:accountId',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot read another account outgoing history',
                method: 'get',
                route: '/api/transaction/outgoing/:accountId',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can read another account outgoing history',
                method: 'get',
                route: '/api/transaction/outgoing/:accountId',
                actor: 'admin',
                expected: 200,
            },
            {
                caseName: 'Anonymous cannot read account incoming history',
                method: 'get',
                route: '/api/transaction/incoming/:accountId',
                actor: 'anonymous',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User cannot read another account incoming history',
                method: 'get',
                route: '/api/transaction/incoming/:accountId',
                actor: 'user',
                expected: 403,
                expectedMessage: 'Not authorized',
            },
            {
                caseName: 'Admin can read another account incoming history',
                method: 'get',
                route: '/api/transaction/incoming/:accountId',
                actor: 'admin',
                expected: 200,
            },
        ];

        it.each(testCases)('$caseName', async ({ method, route, actor, expected, expectedMessage }) => {
            const path = route.replace(':userId', other.userId).replace(':accountId', other.account.accountId);
            const req = request(app)[method](path);
            if (actor !== 'anonymous') {
                req.set('Authorization', `Bearer ${actor === 'admin' ? admin.token : user.token}`);
            }
            const res = await req;
            expect(res.status).toBe(expected);

            if (expectedMessage) {
                expect(res.body).toEqual({
                    message: expectedMessage,
                    code: expected,
                });
            } else if (route === '/api/user/all') {
                expect(res.body.allUsers.map((entry: { userId: string }) => entry.userId).sort())
                    .toEqual([user.userId, other.userId, admin.userId].sort());
            } else if (method === 'delete') {
                expect(res.body.userDeleted.userId).toBe(other.userId);
            } else if (route.startsWith('/api/account/')) {
                expect(res.body.account.accountId).toBe(other.account.accountId);
            } else {
                expect(res.body.transactions).toEqual([]);
            }

            if (method === 'delete') {
                const result = await pool.query('SELECT deleted_at FROM users WHERE id = $1', [other.userId]);
                expect(result.rows).toHaveLength(1);
                if (actor === 'admin') expect(result.rows[0].deleted_at).not.toBeNull();
                else expect(result.rows[0].deleted_at).toBeNull();
            }
        });
    });

    describe('personal history authentication', () => {
        const testCases: HistoryAccessCase[] = [
            {
                caseName: 'Anonymous cannot read personal outgoing history',
                route: '/api/transaction/myOutgoing',
                expected: 401,
                expectedMessage: 'No token',
            },
            {
                caseName: 'Anonymous cannot read personal incoming history',
                route: '/api/transaction/myIncoming',
                expected: 401,
                expectedMessage: 'No token',
            },
        ];

        it.each(testCases)('$caseName', async ({ route, expected, expectedMessage }) => {
            const res = await request(app).get(route);
            expect(res.status).toBe(expected);
            expect(res.body).toEqual({ message: expectedMessage, code: expected });
        });
    });

    it('isolates incoming and outgoing histories for each user, including admins', async () => {
        const actors = [user, other, admin];
        const transactions = [];
        for (let i = 0; i < actors.length; i++) {
            transactions.push(await transfer({
                userId: actors[i].userId,
                toAccountId: actors[(i + 1) % actors.length].account.accountId,
                amount: 10,
                key: `history-${i}`,
            }));
        }

        for (let i = 0; i < actors.length; i++) {
            const actor = actors[i];
            const stranger = actors[(i + 1) % actors.length];
            for (const direction of ['Outgoing', 'Incoming'] as const) {
                const expected = direction === 'Outgoing' ? transactions[i] : transactions[(i + 2) % actors.length];
                const res = await request(app).get(`/api/transaction/my${direction}`)
                    .set('Authorization', `Bearer ${actor.token}`)
                    .query({ userId: stranger.userId, accountId: stranger.account.accountId });
                expect(res.status).toBe(200);
                expect(res.body.transactions.map((entry: TransactionData) => entry.transactionId))
                    .toEqual([expected.transactionId]);

                const privileged = await request(app)
                    .get(`/api/transaction/${direction.toLowerCase()}/${actor.account.accountId}`)
                    .set('Authorization', `Bearer ${admin.token}`);
                expect(privileged.status).toBe(200);
                expect(privileged.body.transactions).toEqual(res.body.transactions);
            }
        }
    });

    describe('transfer ownership', () => {
        const testCases: TransferOwnershipCase[] = [
            {
                caseName: 'Anonymous cannot transfer an amount within the claimed sender balance',
                actor: 'anonymous',
                amount: 50,
                expected: 401,
                expectedSenderBalance: 100,
                expectedRecipientBalance: 100,
                expectedTransactions: 0,
                expectedMessage: 'No token',
            },
            {
                caseName: 'Anonymous cannot transfer an amount above the claimed sender balance',
                actor: 'anonymous',
                amount: 150,
                expected: 401,
                expectedSenderBalance: 100,
                expectedRecipientBalance: 100,
                expectedTransactions: 0,
                expectedMessage: 'No token',
            },
            {
                caseName: 'User transfer debits their own account despite a spoofed sender',
                actor: 'user',
                amount: 50,
                expected: 201,
                expectedSenderBalance: 50,
                expectedRecipientBalance: 150,
                expectedTransactions: 1,
            },
            {
                caseName: 'User cannot use another account balance to cover insufficient funds',
                actor: 'user',
                amount: 150,
                expected: 400,
                expectedSenderBalance: 100,
                expectedRecipientBalance: 100,
                expectedTransactions: 0,
                expectedMessage: 'Not enough balance to transfer',
            },
            {
                caseName: 'Admin transfer debits their own account despite a spoofed sender',
                actor: 'admin',
                amount: 50,
                expected: 201,
                expectedSenderBalance: 50,
                expectedRecipientBalance: 150,
                expectedTransactions: 1,
            },
            {
                caseName: 'Admin cannot use another account balance to cover insufficient funds',
                actor: 'admin',
                amount: 150,
                expected: 400,
                expectedSenderBalance: 100,
                expectedRecipientBalance: 100,
                expectedTransactions: 0,
                expectedMessage: 'Not enough balance to transfer',
            },
        ];

        it.each(testCases)('$caseName', async ({
            actor, amount, expected, expectedSenderBalance, expectedRecipientBalance,
            expectedTransactions, expectedMessage,
        }) => {
            const sender = actor === 'admin' ? admin : user;
            const recipient = actor === 'admin' ? user : admin;
            const req = request(app).post(`/api/transaction/transfer/${recipient.account.accountId}`)
                .set('Idempotency-key', 'ownership')
                .query({ userId: other.userId, fromAccountId: other.account.accountId })
                .send({ amount, userId: other.userId, fromAccountId: other.account.accountId });
            if (actor !== 'anonymous') req.set('Authorization', `Bearer ${sender.token}`);

            const res = await req;
            expect(res.status).toBe(expected);
            expect((await getAccountById(other.account.accountId))?.balance).toBe(500);
            expect((await getAccountById(sender.account.accountId))?.balance).toBe(expectedSenderBalance);
            expect((await getAccountById(recipient.account.accountId))?.balance).toBe(expectedRecipientBalance);

            const transactions = await getAllTransactions();
            const keys = await getAllIdempotencyKeys();
            expect(transactions).toHaveLength(expectedTransactions);
            expect(keys).toHaveLength(expectedTransactions);
            if (expectedTransactions > 0) {
                expect(transactions[0]).toMatchObject({
                    transactionId: res.body.transaction.transactionId,
                    fromAccountId: sender.account.accountId,
                    toAccountId: recipient.account.accountId,
                    amount,
                });
                expect(keys[0].userId).toBe(sender.userId);
            } else {
                expect(res.body).toEqual({ message: expectedMessage, code: expected });
            }
        });
    });
});
