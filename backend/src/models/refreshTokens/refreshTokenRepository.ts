import type { PoolClient } from 'pg';
import pool from '../../config/config.js';
import type { CreateRefreshTokenSession, RefreshTokenSession } from './refreshTokenInterface.js';

const columns = `
    id "sessionId", user_id "userId", family_id "familyId", family_expires_at "familyExpiresAt", token_hash "tokenHash",
    expires_at "expiresAt", created_at "createdAt", consumed_at "consumedAt", revoked_at "revokedAt"
`;

export const hasActiveSession = async (userId: string, familyId: string): Promise<boolean> => {
    const result = await pool.query<{ exists: boolean }>(`
        SELECT EXISTS (
            SELECT 1 FROM refresh_token_sessions
            WHERE user_id = $1 AND family_id = $2
                AND consumed_at IS NULL AND revoked_at IS NULL
                AND expires_at > clock_timestamp()
                AND family_expires_at > clock_timestamp()
        );
    `, [userId, familyId]);
    return result.rows[0].exists;
};

export const createSession = async (
    client: PoolClient,
    data: CreateRefreshTokenSession,
): Promise<RefreshTokenSession> => {
    const { userId, familyId, familyExpiresAt, tokenHash, expiresAt } = data;

    const result = await client.query(`
        INSERT INTO refresh_token_sessions (user_id, family_id, token_hash, expires_at, family_expires_at)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING ${columns};
    `, [userId, familyId, tokenHash, expiresAt, familyExpiresAt]);

    return result.rows[0];
};

export const findSessionByTokenHash = async (
    client: PoolClient,
    tokenHash: string,
): Promise<RefreshTokenSession | null> => {
    const result = await client.query(`
        SELECT ${columns} FROM refresh_token_sessions WHERE token_hash = $1;
    `, [tokenHash]);
    return result.rows[0] ?? null;
};

export const consumeSession = async (
    client: PoolClient,
    tokenHash: string,
): Promise<RefreshTokenSession | null> => {
    const result = await client.query<RefreshTokenSession>(`
        UPDATE refresh_token_sessions
        SET consumed_at = clock_timestamp()
        WHERE token_hash = $1 AND consumed_at IS NULL AND revoked_at IS NULL
            AND expires_at > clock_timestamp()
            AND family_expires_at > clock_timestamp()
        RETURNING ${columns};
    `, [tokenHash]);
    return result.rows[0] ?? null;
};

export const revokeFamily = async (client: PoolClient, familyId: string): Promise<void> => {
    await client.query(`
        UPDATE refresh_token_sessions SET revoked_at = clock_timestamp()
        WHERE family_id = $1 AND revoked_at IS NULL;
    `, [familyId]);
};

// Serialize rotations and reuse detection across all generations of a family.
export const lockFamily = async (client: PoolClient, familyId: string): Promise<void> => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [familyId]);
};
