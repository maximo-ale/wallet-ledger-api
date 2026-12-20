import pool from '../config/config.js';

export const createTables = async() => {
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

    await pool.query(`
        CREATE TABLE IF NOT EXISTS refresh_token_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id),
            family_id UUID NOT NULL,
            family_expires_at TIMESTAMPTZ NOT NULL,
            token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
            expires_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            consumed_at TIMESTAMPTZ,
            revoked_at TIMESTAMPTZ
        );

        CREATE INDEX IF NOT EXISTS refresh_token_sessions_family_id_idx
            ON refresh_token_sessions (family_id);
        CREATE INDEX IF NOT EXISTS refresh_token_sessions_user_id_idx
            ON refresh_token_sessions (user_id);

        ALTER TABLE refresh_token_sessions ADD COLUMN IF NOT EXISTS family_expires_at TIMESTAMPTZ;

        UPDATE refresh_token_sessions AS session
        SET family_expires_at = family.expires_at
        FROM (
            SELECT family_id, MIN(created_at) + INTERVAL '720 hours' AS expires_at
            FROM refresh_token_sessions GROUP BY family_id
        ) AS family
        WHERE session.family_id = family.family_id AND session.family_expires_at IS NULL;

        UPDATE refresh_token_sessions
        SET expires_at = family_expires_at WHERE expires_at > family_expires_at;

        ALTER TABLE refresh_token_sessions ALTER COLUMN family_expires_at SET NOT NULL;
    `);
}
