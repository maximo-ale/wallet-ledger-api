import request from 'supertest';
import { AccountData } from '../src/models/accounts/accountInterface.js';
import { TransactionData } from '../src/models/transactions/transactionInterface.js';

const baseUrl = process.env.API_BASE_URL;

if (!baseUrl) {
    throw new Error('Missing API_BASE_URL');
}

const api = request(baseUrl);

interface User {
    name: string,
    email: string,
    password: string,
    account?: AccountData,
    outgoing?: TransactionData[]
    incoming?: TransactionData[]
}

it('should complete a wallet transaction workflow', async () => {
    const userAData = getRandomUser();
    const userBData = getRandomUser();

    const userA = await registerUser(userAData);
    const userB = await registerUser(userBData);

    const tokenA = await loginUser(userA.email, userAData.password);
    const tokenB = await loginUser(userB.email, userBData.password);
    
    userAData.account = await getUserAccount(tokenA);
    userBData.account = await getUserAccount(tokenB);
    
    expect(userAData.account.accountId).toBe(userA.account.accountId);
    expect(userAData.account.userId).toBe(userA.userId);

    expect(userBData.account.accountId).toBe(userB.account.accountId);
    expect(userBData.account.userId).toBe(userB.userId);
    
    expect(userAData.account.balance).toBe(0);
    expect(userBData.account.balance).toBe(0);
    
    await deposit(300, tokenA, crypto.randomUUID());
    userAData.account = await getUserAccount(tokenA);

    expect(userAData.account.balance).toBe(300);

    const originalTransaction = await transfer(tokenA, userBData.account.accountId, 100, 'key-abc');
    
    userAData.account = await getUserAccount(tokenA);
    userBData.account = await getUserAccount(tokenB);
    
    expect(userAData.account.balance).toBe(200);
    expect(userBData.account.balance).toBe(100);

    const repeatedTransaction = await transfer(tokenA, userBData.account.accountId, 100, 'key-abc');

    userAData.account = await getUserAccount(tokenA);
    userBData.account = await getUserAccount(tokenB);

    expect(repeatedTransaction.transactionId).toBe(originalTransaction.transactionId);

    expect(userAData.account.balance).toBe(200);
    expect(userBData.account.balance).toBe(100);

    userAData.outgoing = await getOutgoingTransactions(tokenA);
    userBData.outgoing = await getOutgoingTransactions(tokenB);
    
    userAData.incoming = await getIncomingTransactions(tokenA);
    userBData.incoming = await getIncomingTransactions(tokenB);

    expect(userAData.outgoing).toHaveLength(1);
    expect(userAData.outgoing[0].amount).toBe(100);
    expect(userAData.outgoing[0].fromAccountId).toBe(userAData.account.accountId);
    expect(userAData.outgoing[0].toAccountId).toBe(userBData.account.accountId);
    expect(userAData.outgoing[0].transactionId).toBe(originalTransaction.transactionId);
    expect(userAData.outgoing[0].type).toBe('transference');
    expect(userAData.outgoing[0].status).toBe('success');

    expect(userAData.incoming).toHaveLength(1);
    expect(userAData.incoming[0].amount).toBe(300);
    expect(userAData.incoming[0].fromAccountId).toBe(null);
    expect(userAData.incoming[0].toAccountId).toBe(userAData.account.accountId);

    expect(userAData.incoming[0].type).toBe('deposit');
    expect(userAData.incoming[0].status).toBe('success');
    
    expect(userBData.outgoing).toHaveLength(0);
    
    expect(userBData.incoming).toHaveLength(1);
    expect(userBData.incoming[0].amount).toBe(100);
    expect(userBData.incoming[0].fromAccountId).toBe(userAData.account.accountId);
    expect(userBData.incoming[0].toAccountId).toBe(userBData.account.accountId);
    expect(userBData.incoming[0].type).toBe('transference');
    expect(userBData.incoming[0].status).toBe('success');

    expect(userAData.outgoing![0].transactionId).toBe(userBData.incoming![0].transactionId);
});

const registerUser = async(userData: User) => {
    const res = await api
        .post(`/api/user/register`)
        .send(userData)
        .expect(201);

    const body = res.body;

    expect(body.token).toBeDefined();
    expect(body.name).toBeDefined();
    expect(body.name).toBe(userData.name);

    return body;
}

const loginUser = async (nameOrEmail: string, password: string): Promise<string> => {
    const res = await api
        .post(`/api/user/login`)
        .send({
            nameOrEmail,
            password,
        })
        .expect(200);
        
    const token = res.body;

    expect(token).toBeDefined();
    expect(typeof token).toBe('string');

    return token;
}

const getRandomUser = (): User => {
    const id = crypto.randomUUID();

    return {
        name: `user-${id.slice(0, 8)}`,
        email: `${id}@example.com`,
        password: crypto.randomUUID(),
    };
}

const deposit = async(amount: number, token: string, idempotencyKey: string): Promise<TransactionData> => {
    const res = await api
        .post(`/api/transaction/deposit`)
        .send({
            amount,
        })
        .set(`Authorization`, `Bearer ${token}`)
        .set(`Idempotency-key`, idempotencyKey)
        .expect(201);

    const body = res.body;

    expect(body.transaction).toBeDefined();
    expect(body.transaction.transactionId).toBeDefined();

    return body.transaction;
}

const transfer = async(token: string, toAccountId: string, amount: number, idempotencyKey: string): Promise<TransactionData> => {
    const res = await api
        .post(`/api/transaction/transfer/${toAccountId}`)
        .send({
            amount,
        })
        .set(`Authorization`, `Bearer ${token}`)
        .set(`Idempotency-key`, idempotencyKey)
        .expect(201);

    const body = res.body;

    expect(body.transaction).toBeDefined();
    expect(body.transaction.transactionId).toBeDefined();

    return body.transaction;
}

const getUserAccount = async(token: string): Promise<AccountData> => {
    const res = await api
        .get(`/api/account/me`)
        .set(`Authorization`, `Bearer ${token}`)
        .expect(200);
    
    const body = res.body;

    expect(body.account).toBeDefined();
    expect(body.account.accountId).toBeDefined();
    
    return res.body.account;
}

const getOutgoingTransactions = async(token: string) => {
    const res = await api
        .get(`/api/transaction/myOutgoing`)
        .set(`Authorization`, `Bearer ${token}`)
        .expect(200);

    const body: { transactions: TransactionData[] } = res.body;

    return body.transactions.map(transaction => ({
        ...transaction,
        amount: Number(transaction.amount)
    }));
}

const getIncomingTransactions = async(token: string) => {
    const res = await api
        .get(`/api/transaction/myIncoming`)
        .set(`Authorization`, `Bearer ${token}`)
        .expect(200);

    const body: { transactions: TransactionData[] } = res.body;

    return body.transactions.map(transaction => ({
        ...transaction,
        amount: Number(transaction.amount)
    }));
}