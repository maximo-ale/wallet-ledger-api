import { Request, Response, NextFunction } from 'express';
import * as userService from './userService.js';
import { UserData, UserWithToken, UserWithTokenAndAccount } from './userInterfaces.js';

interface DeleteUserParams {
    userId: string,
}

export const register = async(req: Request, res: Response) => {
    const userWithToken: UserWithTokenAndAccount = await userService.register(req.body);
    
    return res.status(201).json(userWithToken);
}

export const login = async(req: Request, res: Response) => {
    const token: string = await userService.login(req.body);

    return res.status(200).json(token);
}

export const findAllUsers = async(req: Request, res: Response) => {
    const allUsers: UserData[] = await userService.getAllUsers();

    return res.status(200).json({allUsers});
}

export const deleteUser = async(req: Request<DeleteUserParams>, res: Response) => {
    const userDeleted: UserData = await userService.deleteUserById(req.params.userId);

    return res.status(200).json({userDeleted});
}