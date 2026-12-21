import { Request, Response, NextFunction } from 'express';
import { DefaultError } from '../utils/errors.js';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
    const invalidJson = err.type === 'entity.parse.failed' && err instanceof SyntaxError;
    const isDefaultError = err instanceof DefaultError;
    const isUniqueViolation = err.code === '23505';

    let status = 500;
    let type = 'internal.error';

    if (invalidJson) {
        status = 400;
        type = 'entity.parse.failed';
    } else if (isDefaultError) {
        status = err.errorNumber;
        type = 'application.error';
    } else if (isUniqueViolation) {
        status = 400;
        type = 'database.unique_violation';
    }

    if (process.env.ENVIRONMENT !== 'test') console.log({ type, status });

    if (invalidJson) return res.status(400).json({ message: 'Invalid JSON' });

    if (err instanceof DefaultError){
        return res.status(err.errorNumber).json({
            message: err.message,
            code: err.errorNumber,
        });
    }

    if (err.code === '23505'){
        return res.status(400).json({message: 'Duplicate key error'});
    }

    return res.status(500).json({message: 'Internal server error'});
}
