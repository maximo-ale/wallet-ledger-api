import pool from '../src/config/config.js';
import { redis } from '../src/config/redis.js';
import { resetDB } from '../src/utils/resetDB.js';

beforeAll(async() => {
    await resetDB();
});

afterAll(async() => {
    await pool.end();
    await redis.quit();
});