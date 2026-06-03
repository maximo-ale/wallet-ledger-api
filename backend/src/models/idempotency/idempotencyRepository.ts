import { PoolClient } from 'pg';
import pool from '../../config/config.js';
import { CreateIdempotency, GetIdempotency, IdempotencyData } from './idempotencyInterface.js';

export const createIdempotencyKey = async(client: PoolClient, data: CreateIdempotency): Promise<IdempotencyData | null> => {
    const { userId, key, reqHash } = data;

    const res = await client.query(`
        INSERT INTO idempotency_keys (user_id, key, req_hash, status)
        VALUES ($1, $2, $3, 'processing')
        ON CONFLICT DO NOTHING
        RETURNING
            id "idempotencyId",
            user_id "userId",
            key,
            req_hash "reqHash",
            req_body "body",
            created_at "createdAt",
            updated_at "updatedAt",
            status;
    `, [userId, key, reqHash]);

    if (res.rowCount === 0){
        return null;
    }

    return res.rows[0];
}

export const getIdempotencyKey = async(client: PoolClient, data: GetIdempotency): Promise<IdempotencyData | null> => {
    const { userId, key } = data;

    const res = await client.query(`
        SELECT
            id "idempotencyId",
            user_id "userId",
            key,
            req_hash "reqHash",
            req_body "body",
            created_at "createdAt",
            updated_at "updatedAt",
            status
        FROM idempotency_keys
        WHERE
            user_id = $1 AND
            key = $2;
    `, [userId, key]);

    if (res.rowCount === 0){
        return null;
    }

    return res.rows[0];
}

export const completeIdempotency = async(client: PoolClient, idempotencyToComplete: GetIdempotency, body: unknown) => {
    const { userId, key } = idempotencyToComplete;

    await client.query(`
        UPDATE idempotency_keys
        SET
            status = 'completed',
            req_body = $3
        WHERE
            user_id = $1 AND
            key = $2;
    `, [userId, key, body]);
}