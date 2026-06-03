import pool from '../config/config.js';

export const resetDB = async() => {
    await pool.query(`
        DROP TABLE IF EXISTS users CASCADE;
    `);

    await pool.query(`
        DROP TABLE IF EXISTS accounts CASCADE; 
    `);

    await pool.query(`
        DROP TABLE IF EXISTS transactions CASCADE;
    `);

    await pool.query(`
        DROP TABLE IF EXISTS idempotency_keys CASCADE    
    `);
}

export const cleanDB = async() => {
    await pool.query(`
        TRUNCATE TABLE users, accounts, transactions, idempotency_keys CASCADE
    `);
}