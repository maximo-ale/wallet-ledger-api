import pool from '../config/config.js';

export const createTables = async() => {
    await pool.query(`
        CREATE EXTENSION IF NOT EXISTS pgcrypto;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(50) NOT NULL,
            email VARCHAR(255) NOT NULL UNIQUE,
            role VARCHAR(20) CHECK(role IN ('user', 'admin')) DEFAULT 'user',
            password_hash VARCHAR(255) NOT NULL,
            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
            deleted_at TIMESTAMPTZ
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS accounts (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
            user_id UUID NOT NULL UNIQUE REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
            deleted_at TIMESTAMPTZ
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS transactions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            from_account_id UUID REFERENCES accounts(id),
            to_account_id UUID REFERENCES accounts(id),
            amount BIGINT NOT NULL CHECK (amount > 0),
            type TEXT NOT NULL CHECK (type IN ('transference', 'deposit', 'withdraw')),
            status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CHECK (
                (
                    type = 'deposit'
                    AND from_account_id IS NULL
                    AND to_account_id IS NOT NULL
                ) OR
                (
                    type = 'withdraw'
                    AND from_account_id IS NOT NULL
                    AND to_account_id IS NULL
                ) OR
                (
                    type = 'transference'
                    AND from_account_id IS NOT NULL
                    AND to_account_id IS NOT NULL
                )
            ) 
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS idempotency_keys (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

            user_id UUID NOT NULL REFERENCES users(id),

            key TEXT NOT NULL,
            req_hash TEXT NOT NULL,

            req_body JSONB,

            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

            status VARCHAR(20) CHECK (status IN ('processing', 'completed')),

            UNIQUE (user_id, key)
        );
    `);
}