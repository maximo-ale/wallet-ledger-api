import { Request, Response, NextFunction } from 'express';
import * as userService from './userService.js';
import { UserData, UserWithToken, UserWithTokenAndAccount } from './userInterfaces.js';

interface DeleteUserParams {
    userId: string,
}

const refreshCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.ENVIRONMENT === 'production',
    sameSite: 'strict' as const,
    path: '/api/user',
});

const setRefreshCookie = (res: Response, refreshToken: string, expires: Date) => {
    res.cookie('refreshToken', refreshToken, {
        ...refreshCookieOptions(),
        expires,
    });
};

export const register = async(req: Request, res: Response) => {
    const { refreshToken, refreshTokenExpiresAt, ...userWithToken } = await userService.register(req.body);
    setRefreshCookie(res, refreshToken, refreshTokenExpiresAt);
    
    return res.status(201).json(userWithToken);
}

export const login = async(req: Request, res: Response) => {
    const { token, refreshToken, refreshTokenExpiresAt } = await userService.login(req.body);

    setRefreshCookie(res, refreshToken, refreshTokenExpiresAt);

    return res.status(200).json(token);
}

const getRefreshCookie = (req: Request): string | undefined => {
    const cookie = req.headers.cookie?.split(';')
        .map(part => part.trim())
        .find(part => part.startsWith('refreshToken='));
    try {
        return cookie ? decodeURIComponent(cookie.slice('refreshToken='.length)) : undefined;
    } catch {
        return undefined;
    }
};

export const refresh = async(req: Request, res: Response) => {
    const { token, refreshToken, refreshTokenExpiresAt } = await userService.refresh(getRefreshCookie(req));
    setRefreshCookie(res, refreshToken, refreshTokenExpiresAt);
    return res.status(200).json(token);
};

export const logout = async(req: Request, res: Response) => {
    res.clearCookie('refreshToken', refreshCookieOptions());
    await userService.logout(getRefreshCookie(req));
    return res.status(204).send();
};

export const findAllUsers = async(req: Request, res: Response) => {
    const allUsers: UserData[] = await userService.getAllUsers();

    return res.status(200).json({allUsers});
}

export const deleteUser = async(req: Request<DeleteUserParams>, res: Response) => {
    const userDeleted: UserData = await userService.deleteUserById(req.params.userId);

    return res.status(200).json({userDeleted});
}
