import JWT from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config({quiet: true});

export const generateToken = (userId: string, role: 'user' | 'admin', familyId: string): string => {
    return JWT.sign({userId, role, familyId}, process.env.JWT_SECRET!, { expiresIn: '15m'});
}
