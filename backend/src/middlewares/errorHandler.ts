import { Request, Response, NextFunction } from 'express';
import { DefaultError } from '../utils/errors.js';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
    if (process.env.ENVIRONMENT !== 'test' && err.code !== 500) console.log(err);

    if (err instanceof DefaultError){
        return res.status(err.errorNumber).json({
            message: err.message,
            code: err.errorNumber,
        });
    }

    if (err.code === '23505'){
        return res.status(400).json({message: 'Duplicate key error'});
    }

    if (err instanceof Error) return res.status(500).json({message: 'Internal server error'});

    next();
}