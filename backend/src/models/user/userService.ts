import { generateToken } from '../../utils/tokenGenerator.js';
import { Login, Register, UserData, UserDataWithPassword, UserWithTokenAndAccount,  } from './userInterfaces.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js'
import bcrypt from 'bcrypt';
import { AccountData } from '../accounts/accountInterface.js';

import * as userRepository from './userRepository.js';
import * as accountRepository from '../accounts/accountRepository.js';
import { withTransaction } from '../../db/transactionManager.js';
import { PoolClient } from 'pg';

export const register = async(data: Register): Promise<UserWithTokenAndAccount> => {
    return withTransaction(async(client: PoolClient) => {
        const { name, email, password } = data;
    
        let { role } = data;
    
        if (!role) role = 'user';
    
        const hashedPassword: string = await bcrypt.hash(password, 10);
    
        const userData = {
            name,
            email,
            role,
            password,
        }

        const newUser: UserData = await userRepository.register(client, {name, email, role, password: hashedPassword});

        const userAccount: AccountData = await accountRepository.createAccount(client, {userId: newUser.userId});
        
        const token = generateToken(newUser.userId, role || 'user');
    
        return {...newUser, token, account: userAccount};
    });
}

export const login = async(data: Login): Promise<string> => {
    const { nameOrEmail, password } = data;
    const fakePassword: string = "$2a$10$3rG14pYiZyUNs0Z9FfFJ5uYSUYrmLqRF1B4JlhXyzr8krXFC0H32C";

    let error: boolean = false;

    const user: UserDataWithPassword | null = await userRepository.findUserByNameOrEmail(nameOrEmail);
    
    const passwordMatches = await bcrypt.compare(password, user?.password || fakePassword);

    if ((user && !passwordMatches) || !user){
        throw new BadRequestError("Invalid credentials");
    }

    const token: string = generateToken(user.userId, user.role || 'user');

    return token;
} 

export const getAllUsers = async() => {
    const allUsers: UserDataWithPassword[] = await userRepository.findAllUsers();

    return allUsers;
}

export const deleteUserById = async(userId: string): Promise<UserData> => {
    const deletedUser: UserData | null = await userRepository.deleteUserById(userId);

    if (!deletedUser){
        throw new NotFoundError('User not found');
    }

    return deletedUser;
}