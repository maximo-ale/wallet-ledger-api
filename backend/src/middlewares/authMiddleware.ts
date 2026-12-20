import { Request, Response, NextFunction } from 'express';
import { NotAuthorizedError, NotFoundError, NoTokenError } from '../utils/errors.js';
import JWT from 'jsonwebtoken';
import dotenv from 'dotenv';
import { z } from 'zod';

import * as userRepository from '../models/user/userRepository.js'
import { hasActiveSession } from '../models/refreshTokens/refreshTokenRepository.js';
import { UserData } from '../models/user/userInterfaces.js';

dotenv.config({quiet: true});

interface Decoded {
    userId: string,
    role: 'user' | 'admin',
    familyId: string,
}

export const auth = async(req: Request, res: Response, next: NextFunction) => {
    const token = req.header('Authorization')?.split(' ')[1];

    if (!token){
        throw new NoTokenError('No token'); 
    }

    let decoded: Decoded;

    try {
        decoded = JWT.verify(token, process.env.JWT_SECRET!) as Decoded;
    } catch {
        throw new NoTokenError('Invalid token');
    }

    if (!z.uuid().safeParse(decoded.userId).success || !z.uuid().safeParse(decoded.familyId).success ||
        (decoded.role !== 'user' && decoded.role !== 'admin')){
        throw new NoTokenError('Invalid token credentials');
    }

    if (!await hasActiveSession(decoded.userId, decoded.familyId)) {
        throw new NoTokenError('Invalid session');
    }

    req.userId = decoded.userId;

    const user: UserData | null = await userRepository.findUserById(req.userId);

    if (!user){
        throw new NotFoundError('User not found in database');
    }

    req.role = user.role;

    next();
}

export const admin = async(req: Request, res: Response, next: NextFunction) => {
    const role = req.role;

    if (role !== 'admin'){
        throw new NotAuthorizedError('Not authorized');
    }

    next();
}
