import JWT from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

export const generateToken = (userId: string, role: 'user' | 'admin'): string => {
    return JWT.sign({userId, role}, process.env.JWT_SECRET!, { expiresIn: '10000h'});
}