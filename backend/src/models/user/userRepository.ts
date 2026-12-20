import { Login, Register, UserData, UserDataWithPassword } from './userInterfaces.js';
import pool from '../../config/config.js';
import { PoolClient } from 'pg';

export const register = async(client: PoolClient, data: Register): Promise<UserData> => {
    const { name, email, role, password } = data;
    const res = await client.query(`
        INSERT INTO users (name, email, role, password_hash)
        VALUES ($1, $2, $3, $4)
        RETURNING id "userId", name, email, role;
    `, [name, email, role, password]);

    const row = res.rows[0];

    return {
        userId: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
    }
}

export const findUserByNameOrEmail = async (nameOrEmail: string): Promise<UserDataWithPassword | null> => {
    const res = await pool.query(`
        SELECT id "userId", name, email, role, password_hash "password"
        FROM users
        WHERE (name = $1 OR email = $1)
        AND deleted_at IS NULL;  
    `, [nameOrEmail]);

    if (res.rowCount === 0){
        return null;
    }

    return res.rows[0];
}

export const findAllUsers = async(): Promise<UserData[]> => {
    const res = await pool.query(`
        SELECT id "userId", name, email, role
        FROM users
        WHERE deleted_at IS NULL
    `);

    return res.rows;
}

export const deleteUserById = async(userId: string): Promise<UserData | null> => {
    const res = await pool.query(`
       UPDATE users
       SET deleted_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id "userId", name, email, role;
    `, [userId]);

    if (res.rowCount === 0){
        return null;
    }

    return res.rows[0];
}

export const findUserById = async(userId: string): Promise<UserData | null> => {
    const res = await pool.query(`
       SELECT id "userId", name, email, role
       FROM users
       WHERE id = $1
       AND deleted_at IS NULL; 
    `, [userId]);

    if (res.rowCount === 0){
        return null;
    }

    return res.rows[0];
}
