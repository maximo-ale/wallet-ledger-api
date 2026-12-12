import { Pool } from 'pg';

const database = process.env.PG_DATABASE;
const host = process.env.PG_HOST;
const user = process.env.PG_USERNAME;
const password = process.env.PG_PASSWORD;
const port = Number(process.env.PG_PORT);

const invalidVariables: string[] = [];

if (!database || database.trim() === ""){
    invalidVariables.push("PG_DATABASE");
}

if (!host || host.trim() === ""){
    invalidVariables.push("PG_HOST");
}

if (!user || user.trim() === ""){
    invalidVariables.push("PG_USERNAME");
}

if (!password || password.trim() === ""){
    invalidVariables.push("PG_PASSWORD");
}

if (!port || !Number.isInteger(port) || port <= 0 || port > 65535){
    invalidVariables.push("PG_PORT");
}

if (invalidVariables.length > 0){
    throw new Error("Invalid variables: " + invalidVariables.join(", "));
}

const pool = new Pool({
    host,
    user,
    password,
    port,
    database,
});

export default pool;