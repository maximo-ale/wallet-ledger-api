import { Request, Response } from 'express';
import * as accountService from './accountService.js';
import { AccountData } from './accountInterface.js';

export const getMyAccount = async(req: Request, res: Response) => {
    const account: AccountData = await accountService.getUserAccount(req.userId!);

    return res.status(200).json({ account });
}

export const getUserAccount = async(req: Request<{userId: string}>, res: Response) => {
    const account: AccountData = await accountService.getUserAccount(req.params.userId);

    return res.status(200).json({ account });
}

export const getAccountById = async(req: Request<{accountId: string}>, res: Response) => {
    const account: AccountData = await accountService.getAccountById(req.params.accountId);

    return res.status(200).json({ account });
}