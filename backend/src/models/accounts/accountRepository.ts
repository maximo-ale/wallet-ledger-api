import { Pool, PoolClient } from 'pg';
import pool from '../../config/config.js';
import { AccountData, CreateAccount } from './accountInterface.js';

export const createAccount = async(client: PoolClient, data: CreateAccount): Promise<AccountData> => {
    const { userId } = data;

    const res = await client.query(`
        INSERT INTO accounts (user_id)
        VALUES ($1)
        RETURNING id "accountId", user_id "userId", balance, created_at
    `, [userId]);

    const account = res.rows[0];

    return {
        ...account,
        balance: Number(account.balance),
    }
}

export const getUserAccount = async(userId: string, client?: PoolClient): Promise<AccountData | null> => {
    const db = client ? client : pool;
    
    const res = await db.query(`
        SELECT id "accountId", user_id "userId", balance, created_at "createdAt"
        FROM accounts
        WHERE user_id = $1;
    `, [userId]);

    if (res.rowCount === 0){
        return null;
    }

    const account = res.rows[0];

    return {
        ...account,
        balance: Number(account.balance)
    }
}

export const getUserAccountForUpdate = async(client: PoolClient, userId: string): Promise<AccountData | null> => {
    const res = await client.query(`
        SELECT id "accountId", user_id "userId", balance, created_at "createdAt"
        FROM accounts
        WHERE user_id = $1
    `, [userId]);

    if (res.rowCount === 0){
        return null;
    }

    const account = res.rows[0];

    return {
        ...account,
        balance: Number(account.balance)
    }
}

export const getAccountById = async(accountId: string): Promise<AccountData | null> => {
    const res = await pool.query(`
       SELECT id "accountId", user_id "userId", balance, created_at
       FROM accounts
       WHERE id = $1; 
       `, [accountId]);
       
    if (res.rowCount === 0){
       return null;
    }
    
    const account = res.rows[0];
    
    return {
        ...account,
        balance: Number(account.balance),
    }
}
    
export const getAccountByIdForUpdate = async(client: PoolClient, accountId: string): Promise<AccountData | null> => {
    const res = await client.query(`
        SELECT id "accountId", user_id "userId", balance, created_at "createdAt"
        FROM accounts
        WHERE id = $1
        FOR UPDATE;
    `, [accountId]);

    if (res.rowCount === 0){
        return null;
    }

    const account = res.rows[0];

    return {
        ...account,
        balance: Number(account.balance),
    }
}

export const addBalanceToAccount = async(client: PoolClient, accountId: string, newBalance: number): Promise<AccountData> => {
    const res = await client.query(`
        UPDATE accounts
        SET balance = balance + $2
        WHERE id = $1
        RETURNING id "accountId", user_id "userId", balance;
    `, [accountId, newBalance]);

    const account = res.rows[0];

    return {
        ...account,
        balance: Number(account.balance),
    }
}