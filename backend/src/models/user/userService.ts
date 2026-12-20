import { generateToken } from '../../utils/tokenGenerator.js';
import { Login, Register, UserData, UserDataWithPassword, UserWithTokenAndAccount,  } from './userInterfaces.js';
import { BadRequestError, NotFoundError, NoTokenError } from '../../utils/errors.js'
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AccountData } from '../accounts/accountInterface.js';

import * as userRepository from './userRepository.js';
import * as accountRepository from '../accounts/accountRepository.js';
import * as refreshTokenRepository from '../refreshTokens/refreshTokenRepository.js';
import { withTransaction } from '../../db/transactionManager.js';
import { PoolClient } from 'pg';

const issueTokens = async(
    client: PoolClient, user: UserData, familyId: string = randomUUID(),
    familyExpiresAt?: Date,
) => {
    const refreshToken = randomBytes(32).toString('base64url');
    const now = Date.now();
    familyExpiresAt ??= new Date(now + 30 * 24 * 60 * 60 * 1000);
    if (familyExpiresAt.getTime() <= now) throw new NoTokenError('Invalid refresh token');
    const refreshTokenExpiresAt = new Date(Math.min(now + 7 * 24 * 60 * 60 * 1000, familyExpiresAt.getTime()));

    await refreshTokenRepository.createSession(client, {
        userId: user.userId,
        familyId,
        familyExpiresAt,
        tokenHash: createHash('sha256').update(refreshToken).digest('hex'),
        expiresAt: refreshTokenExpiresAt,
    });

    return {
        token: generateToken(user.userId, user.role || 'user', familyId),
        refreshToken,
        refreshTokenExpiresAt,
    };
};

export const register = async(data: Register): Promise<UserWithTokenAndAccount & { refreshToken: string; refreshTokenExpiresAt: Date }> => {
    return withTransaction(async(client: PoolClient) => {
        const { name, email, password } = data;
    
        const role = 'user';
    
        const hashedPassword: string = await bcrypt.hash(password, 10);
    
        const userData: Register = {
            name,
            email,
            role,
            password: hashedPassword,
        }

        const newUser: UserData = await userRepository.register(client, userData);

        const userAccount: AccountData = await accountRepository.createAccount(client, {userId: newUser.userId});
        
        const tokens = await issueTokens(client, newUser);
    
        return {...newUser, ...tokens, account: userAccount};
    });
}

export const login = async(data: Login) => {
    const { nameOrEmail, password } = data;
    const fakePassword: string = "$2a$10$3rG14pYiZyUNs0Z9FfFJ5uYSUYrmLqRF1B4JlhXyzr8krXFC0H32C";

    const user: UserDataWithPassword | null = await userRepository.findUserByNameOrEmail(nameOrEmail);
    
    const passwordMatches = await bcrypt.compare(password, user?.password || fakePassword);

    if ((user && !passwordMatches) || !user){
        throw new BadRequestError("Invalid credentials");
    }

    return withTransaction(client => issueTokens(client, user));
} 

export const refresh = async(refreshToken: string | undefined) => {
    if (!refreshToken || !/^[A-Za-z0-9_-]{43}$/.test(refreshToken)) {
        throw new NoTokenError('Invalid refresh token');
    }

    const result = await withTransaction(async client => {
        const tokenHash = createHash('sha256').update(refreshToken).digest('hex');
        const existing = await refreshTokenRepository.findSessionByTokenHash(client, tokenHash);
        if (!existing) throw new NoTokenError('Invalid refresh token');

        await refreshTokenRepository.lockFamily(client, existing.familyId);
        const session = await refreshTokenRepository.consumeSession(
            client, tokenHash,
        );
        if (!session) {
            const inactive = await refreshTokenRepository.findSessionByTokenHash(client, tokenHash);
            if (inactive?.consumedAt) {
                await refreshTokenRepository.revokeFamily(client, inactive.familyId);
                // Return normally so revocation commits before the authentication error.
                return null;
            }
            throw new NoTokenError('Invalid refresh token');
        }

        const user = await userRepository.findUserById(session.userId);
        if (!user) throw new NoTokenError('Invalid refresh token');

        return issueTokens(client, user, session.familyId, session.familyExpiresAt);
    });
    if (!result) throw new NoTokenError('Invalid refresh token');
    return result;
};

export const logout = async(refreshToken: string | undefined): Promise<void> => {
    if (!refreshToken || !/^[A-Za-z0-9_-]{43}$/.test(refreshToken)) return;

    await withTransaction(async client => {
        const tokenHash = createHash('sha256').update(refreshToken).digest('hex');
        const session = await refreshTokenRepository.findSessionByTokenHash(client, tokenHash);
        if (!session) return;

        await refreshTokenRepository.lockFamily(client, session.familyId);
        await refreshTokenRepository.revokeFamily(client, session.familyId);
    });
};

export const getAllUsers = async() => {
    const allUsers: UserData[] = await userRepository.findAllUsers();

    return allUsers;
}

export const deleteUserById = async(userId: string): Promise<UserData> => {
    const deletedUser: UserData | null = await userRepository.deleteUserById(userId);

    if (!deletedUser){
        throw new NotFoundError('User not found');
    }

    return deletedUser;
}
