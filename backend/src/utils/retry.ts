import { PoolClient } from "pg";
import { sleep } from "./sleep.js";

const RETRYABLE_POSTGRES_ERRORS = new Set([
    '40001',
    '40P01',
    '55P03',
]);

export const isRetrayableError = (error: unknown): boolean => {
    if (typeof error === 'object' && error !== null && 'code' in error){
        const pgError = error as { code: string };

        return RETRYABLE_POSTGRES_ERRORS.has(pgError.code);
    }

    return false;
}

export const getDelay = (attempt: number): number => {
    const baseDelay = 50 * 2 ** (attempt - 1);
    const jitter = Math.floor(Math.random() * 25);

    return baseDelay + jitter
}

export const withRetry = async <T>(operation: () => Promise<T>, attempts: number = 3): Promise<T> => {
    let lastError: unknown;

    for (let i = 1; i <= attempts; i++){
        try {
            return await operation();
        } catch (err) {
            lastError = err;

            const retry: boolean = isRetrayableError(lastError);

            if (i === attempts || !retry){
                throw err;
            }

            const delayTime = getDelay(i);
            await sleep(delayTime);
        }
    }

    throw lastError;
}