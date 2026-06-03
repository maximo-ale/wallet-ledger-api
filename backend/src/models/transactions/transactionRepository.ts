import { PoolClient } from 'pg';
import pool from '../../config/config.js';
import { CreateTransaction, TransactionData } from './transactionInterface.js';

export const createTransaction = async(client: PoolClient, data: CreateTransaction): Promise<TransactionData> => {
    const { amount, fromAccountId, toAccountId, type } = data;

    const res = await client.query(`
        INSERT INTO transactions (amount, from_account_id, to_account_id, type, status)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING
            id "transactionId",
            from_account_id "fromAccountId",
            to_account_id "toAccountId",
            type,
            status;
    `, [amount, fromAccountId, toAccountId, type, 'success']);

    return res.rows[0];
}

export const getUserOutgoingTransfersByAccountId = async(accountId: string): Promise<TransactionData[]> => {
    const res = await pool.query(`
        SELECT
            id "transactionId",
            from_account_id "fromAccountId",
            to_account_id "toAccountId",
            amount,
            type,
            status,
            created_at "transactionDate"
        FROM transactions
        WHERE from_account_id = $1
        AND status = 'success';
    `, [accountId]);

    return res.rows;
}

export const getUserIncomingTransfersByAccountId = async(accountId: string): Promise<TransactionData[]> => {
    const res = await pool.query(`
        SELECT
            id "transactionId",
            from_account_id "fromAccountId",
            to_account_id "toAccountId",
            amount,
            type,
            status,
            created_at "transactionDate"
        FROM transactions t
        WHERE to_account_id = $1 
        AND status = 'success';
    `, [accountId]);

    return res.rows;
}