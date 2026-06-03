import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis.js';
import { TooManyRequestsError } from '../utils/errors.js';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

interface RateLimitConfig {
    limit: number,
    window: number,
    getKey: (req: Request) => string,
}

export const rateLimit = (config: RateLimitConfig) => {
    return async(req: Request, res: Response, next: NextFunction) => {
        if (process.env.ENVIRONMENT === 'test') {
            next();
            return;
        }

        const { limit, window, getKey } = config;

        const key = getKey(req);

        const current = await redis.incr(`${key}`);
        
        if (current === 1){
            await redis.expire(`${key}`, window);
        }

        const ttl = await redis.ttl(key);

        if (current > limit){
            throw new TooManyRequestsError(`Too many requests, try again in ${ttl} seconds`);
        }

        next();
    }
}