import { Redis } from 'ioredis';

const host = process.env.REDIS_HOST;
const port = Number(process.env.REDIS_PORT);

const invalidVariables: string[] = [];

if (!host || host.trim() === ""){
    invalidVariables.push("REDIS_HOST")
}

if (!port || !Number.isInteger(port) || port <= 0 || port > 65535){
    invalidVariables.push("REDIS_PORT");
}

if (invalidVariables.length > 0){
    throw new Error("Invalid variables: " + invalidVariables.join(", "));
}

export const redis = new Redis({
    host,
    port,
});
