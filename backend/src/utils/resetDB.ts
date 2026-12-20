import type { PoolClient } from 'pg';
import pool from '../config/config.js';
import { NotAuthorizedError } from './errors.js';

export const resetDB = async() => {
    verifyEnvironment();

    const client = await pool.connect();

    try {
        await verifyAuthorization(client);
        
        await client.query(`
            DROP TABLE IF EXISTS
                public.users,
                public.accounts, 
                public.transactions,
                public.idempotency_keys,
                public.refresh_token_sessions
        `);
    } finally {
        client.release();
    }
}

export const cleanDB = async() => {
    verifyEnvironment();

    const client = await pool.connect();

    try {
        await verifyAuthorization(client);
    
        await client.query(`
            TRUNCATE TABLE public.users, public.accounts, public.transactions, public.idempotency_keys, public.refresh_token_sessions
        `);
    } finally {
        client.release();
    }
}

const verifyAuthorization = async(client: PoolClient): Promise<void> => {
    const errors: string[] = [];

    const res = await client.query(`
        SELECT current_database(), current_user;    
    `);

    if (res.rows[0].current_database !== "wallet_test_db"){
        errors.push('PG_DATABASE');
    }

    if (res.rows[0].current_user !== "wallet_test"){
        errors.push('PG_USERNAME');
    }


    if (errors.length > 0){
        throw new NotAuthorizedError('Not authorized to reset database in current ' + errors.join(', '));
    }
}

const verifyEnvironment = (): void => {
    if (process.env.ENVIRONMENT !== "test"){
        throw new NotAuthorizedError('Not authorized in current ENVIRONMENT');
    }
}
