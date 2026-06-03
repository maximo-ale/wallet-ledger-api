import { NotFoundError } from '../../utils/errors.js';
import { AccountData } from './accountInterface.js';
import * as accountRepository from './accountRepository.js';

export const getUserAccount = async(userId: string): Promise<AccountData> => {
    const account: AccountData | null = await accountRepository.getUserAccount(userId);
    
    if (!account){
        throw new NotFoundError('User does not have an account');
    }

    return account;
}

export const getAccountById = async(accountId: string): Promise<AccountData> => {
    const account: AccountData | null = await accountRepository.getAccountById(accountId);

    if (!account){
        throw new NotFoundError('Account not found');
    }

    return account;
}