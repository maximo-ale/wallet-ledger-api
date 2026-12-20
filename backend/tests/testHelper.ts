import { Register, UserData, UserWithToken, UserWithTokenAndAccount} from '../src/models/user/userInterfaces.js';

import * as userRepository from '../src/models/user/userRepository.js';
import * as accountRepository from '../src/models/accounts/accountRepository.js';
import * as refreshTokenRepository from '../src/models/refreshTokens/refreshTokenRepository.js';
import * as transactionRepository from '../src/models/transactions/transactionRepository.js';
import type { IdempotencyData } from '../src/models/idempotency/idempotencyInterface.js';

import { generateToken } from '../src/utils/tokenGenerator.js'
import { AccountData } from '../src/models/accounts/accountInterface.js';
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pool from '../src/config/config.js';
import { withTransaction } from '../src/db/transactionManager.js';
import { PoolClient } from 'pg';

export const createUser = async(data: Register, initialBalance?: number, withSession = true): Promise<UserWithTokenAndAccount> => {
    return withTransaction(async(client: PoolClient) => {
        const { name, email, role, password } = data;
    
        const hashedPassword = await bcrypt.hash(password, 10);
    
        const user: UserData = await userRepository.register(client, {
            name,
            email,
            role,
            password: hashedPassword,
        });
    
        const userAccount: AccountData = await accountRepository.createAccount(client, {
            userId: user.userId,
        });
    
        if (initialBalance && initialBalance >= 0){
            const updatedAccount = await accountRepository.addBalanceToAccount(
                client,
                userAccount.accountId,
                initialBalance
            );

            userAccount.balance = updatedAccount.balance;
        }
    
        const familyId = randomUUID();
        if (withSession) {
            await refreshTokenRepository.createSession(client, {
                userId: user.userId, familyId,
                familyExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                tokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            });
        }
        const token = generateToken(user.userId, user.role || 'user', familyId);

        return { ...user, token, account: userAccount}
    });
}

export const getAccountById = async(accountId: string): Promise<AccountData | null> => {
    const account: AccountData | null = await accountRepository.getAccountById(accountId);

    return account;
}

export const getAllTransactions = async () => {
    const res = await pool.query(`
        SELECT
            id "transactionId",
            from_account_id "fromAccountId",
            to_account_id "toAccountId",
            amount,
            type,
            status
        FROM transactions;
    `);

    return res.rows.map(row => ({
        ...row,
        amount: Number(row.amount),
    }));
};

export const getAllIdempotencyKeys = async (): Promise<IdempotencyData[]> => {
    const res = await pool.query(`
        SELECT
            id "idempotencyId",
            user_id "userId",
            key,
            req_hash "reqHash",
            req_body "body",
            created_at "createdAt",
            updated_at "updatedAt",
            status
        FROM idempotency_keys;
    `);

    return res.rows;
};
