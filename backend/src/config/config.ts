import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

let database: string | undefined = process.env.PG_DATABASE;
let host: string | undefined = process.env.PG_HOST;

if (process.env.ENVIRONMENT === 'test'){
    database = process.env.PG_TESTDATABASE;
    host = process.env.PG_TEST_HOST;
}



const pool = new Pool({
    host,
    user: process.env.PG_USERNAME,
    password: process.env.PG_PASSWORD,
    port: Number(process.env.PG_PORT),
    database,
});

export default pool;