import { PoolClient } from 'pg';
import pool from '../config/config.js';
import { withRetry } from '../utils/retry.js';

export const withTransaction = async<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> => {
    const client = await pool.connect();

    try {
        await client.query(`BEGIN`);
        
        const res = await callback(client);

        await client.query(`COMMIT`);
        return res;
    } catch (err) {
        await client.query(`ROLLBACK`);
        throw err;
    } finally {
        client.release();
    }
}

export const withTransactionRetry = async<T>(callback: (client: PoolClient) => Promise<T>, attempts: number = 3): Promise<T> => {
    return await withRetry(() => withTransaction(callback), attempts);
}