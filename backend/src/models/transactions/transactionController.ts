import { Request, Response } from 'express';
import * as transactionService from './transactionService.js';
import { BadRequestError } from '../../utils/errors.js';

interface AccountId {
    accountId: string,
}

export const deposit = async(req: Request, res: Response) => {
    const { amount } = req.body;

    const key: string | string[] | undefined = req.headers['idempotency-key'];

    if (!key){
        throw new BadRequestError('Key not provided');
    }

    const transactionCreated = await transactionService.deposit({
        userId: req.userId!,
        amount,
        key: key as string,
    });

    return res.status(201).json({transaction: transactionCreated});
}

export const transfer = async(req: Request, res: Response) => {
    const { amount } = req.body;
    const { accountId } = req.params;

    const key: string | string[] | undefined = req.headers['idempotency-key'];

    if (!key){
        throw new BadRequestError('Key not provided');
    }

    const transactionCreated = await transactionService.transfer({
        userId: req.userId!,
        toAccountId: accountId as string,
        amount,
        key: key as string,
    });

    return res.status(201).json({transaction: transactionCreated});
}

export const myOutgoingTransfers = async(req: Request, res: Response) => {
    const transactions = await transactionService.getUserOutgoingTransfers(req.userId!);

    return res.status(200).json({transactions});
}

export const myIncomingTransfers = async(req: Request, res: Response) => {
    const transactions = await transactionService.getUserIncomingTransfers(req.userId!);

    return res.status(200).json({transactions});
}

export const getAccountOutgoingTransfers = async(req: Request<AccountId>, res: Response) => {
    const userOutgoingTransactions = await transactionService.getAccountOutgoingTransfers(req.params.accountId);

    return res.status(200).json({transactions: userOutgoingTransactions});
}

export const getAccountIncomingTransfers = async(req: Request<AccountId>, res: Response) => {
    const userIncomingTransactions = await transactionService.getAccountIncomingTransfers(req.params.accountId);

    return res.status(200).json({transactions: userIncomingTransactions});
}