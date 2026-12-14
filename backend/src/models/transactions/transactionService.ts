import { CreateTransaction, DepositServiceData, TransactionData, TransferenceServiceData } from './transactionInterface.js';

import * as transactionRepository from './transactionRepository.js';
import * as accountRepository from '../accounts/accountRepository.js';
import * as idempotencyRepository from '../idempotency/idempotencyRepository.js';

import { AccountData } from '../accounts/accountInterface.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import pool from '../../config/config.js';
import { withRetry } from '../../utils/retry.js';
import { PoolClient } from 'pg';
import { withTransactionRetry } from '../../db/transactionManager.js';
import { IdempotencyData } from '../idempotency/idempotencyInterface.js';

import { hashBody } from '../../utils/bodyHash.js';

export const deposit = async(data: DepositServiceData): Promise<TransactionData> => {
    return withTransactionRetry(async(client: PoolClient) => {
        const { userId, amount, key } = data;

        const reqHash: string = hashBody({
            operation: 'deposit',
            userId,
            amount,
        });

        const idempotencyKey: IdempotencyData | null = await idempotencyRepository.createIdempotencyKey(client, { userId, key, reqHash });
        
        if (!idempotencyKey){
            const existingIdempotencyKey: IdempotencyData | null = await idempotencyRepository.getIdempotencyKey(client, { userId, key });

            if (!existingIdempotencyKey){
                throw new ConflictError('Conflict error');
            }

            if (existingIdempotencyKey.reqHash !== reqHash){
                throw new ConflictError('Different requests with the same key is not allowed');
            }

            if (existingIdempotencyKey.status === 'processing'){
                throw new ConflictError('Request is already being processed');
            }

            if (existingIdempotencyKey.status !== 'completed' || !existingIdempotencyKey.body){
                throw new ConflictError('Idempotency key has not been processed yet');
            }

            if (existingIdempotencyKey.status === 'completed'){
                return existingIdempotencyKey.body as TransactionData;
            }
        }

        const accountToDeposit: AccountData | null = await accountRepository.getUserAccountForUpdate(client, userId);
    
        if (!accountToDeposit){
            throw new NotFoundError('You do not have an account');
        }
    
        await accountRepository.addBalanceToAccount(client, accountToDeposit.accountId, amount);
    
        const transaction: TransactionData = await transactionRepository.createTransaction(client, {
            toAccountId: accountToDeposit.accountId,
            amount,
            type: 'deposit',
        });

        await idempotencyRepository.completeIdempotency(client, { userId, key }, transaction);
    
        return transaction;
    }, 3);
}

export const transfer = async(data: TransferenceServiceData): Promise<TransactionData> => {
    return withTransactionRetry(async(client: PoolClient) => {
        const { userId, toAccountId, amount, key } = data;

        const userAccount: AccountData | null = await accountRepository.getUserAccount(userId, client);

        if (!userAccount){
            throw new NotFoundError('You do not have an account');
        }

        const reqHash: string = hashBody({
            operation: 'transfer',
            userId,
            toAccountId,
            amount,
        });

        const idempotencyKey: IdempotencyData | null = await idempotencyRepository.createIdempotencyKey(client, { userId, key, reqHash });
        
        if (!idempotencyKey){
            const existingIdempotencyKey: IdempotencyData | null = await idempotencyRepository.getIdempotencyKey(client, { userId, key });

            if (!existingIdempotencyKey){
                throw new ConflictError('Conflict error');
            }

            if (existingIdempotencyKey.reqHash !== reqHash){
                throw new ConflictError('Different requests with the same key is not allowed');
            }

            if (existingIdempotencyKey.status === 'processing'){
                throw new ConflictError('Request is already being processed');
            }

            if (existingIdempotencyKey.status !== 'completed' || !existingIdempotencyKey.body){
                throw new ConflictError('Idempotency key has not been processed yet');
            }

            if (existingIdempotencyKey.status === 'completed'){
                return existingIdempotencyKey.body as TransactionData;
            }
        }

        const userAccountId: string = userAccount.accountId;
        
        const [id1, id2] = [userAccountId, toAccountId].sort((a: string, b: string) => a.localeCompare(b));

        const account1 = await accountRepository.getAccountByIdForUpdate(client, id1);
        const account2 = await accountRepository.getAccountByIdForUpdate(client, id2);

        if (!account1 || !account2){
            throw new NotFoundError('Account not found');
        }

        const fromAccount: AccountData = account1.accountId === userAccountId ? account1 : account2;
        const toAccount: AccountData = account2.accountId === toAccountId ? account2 : account1;
        
        
        if (fromAccount.accountId === toAccount.accountId){
            throw new BadRequestError('You cannot transfer to yourself');
        }
    
        if (fromAccount.balance < amount){
            throw new BadRequestError('Not enough balance to transfer');
        }
        
        await accountRepository.addBalanceToAccount(client, fromAccount.accountId, -amount);
        await accountRepository.addBalanceToAccount(client, toAccount.accountId, amount);
    
        const transaction: TransactionData = await transactionRepository.createTransaction(client, {
            fromAccountId: userAccount.accountId,
            toAccountId,
            amount,
            type: 'transference',
        });
    
        await idempotencyRepository.completeIdempotency(client, { userId, key }, transaction);
        
        return transaction;
    }, 3);
}

export const getUserOutgoingTransfers = async(userId: string): Promise<TransactionData[]> => {
    const userAccount: AccountData | null = await accountRepository.getUserAccount(userId);

    if (!userAccount){
        throw new NotFoundError('You do not have an account');
    }

    const transactions: TransactionData[] = await transactionRepository.getUserOutgoingTransfersByAccountId(userAccount.accountId);

    return transactions;
}

export const getUserIncomingTransfers = async(userId: string): Promise<TransactionData[]> => {
    const userAccount: AccountData | null = await accountRepository.getUserAccount(userId);

    if (!userAccount){
        throw new NotFoundError('You do not have an account');
    }
    
    const transactions: TransactionData[] = await transactionRepository.getUserIncomingTransfersByAccountId(userAccount.accountId);

    return transactions;
}

export const getAccountOutgoingTransfers = async(accountId: string): Promise<TransactionData[]> => {
    const transactions: TransactionData[] = await transactionRepository.getUserOutgoingTransfersByAccountId(accountId);

    return transactions;
}

export const getAccountIncomingTransfers = async(accountId: string): Promise<TransactionData[]> => {
    const transactions: TransactionData[] = await transactionRepository.getUserIncomingTransfersByAccountId(accountId);

    return transactions;
}