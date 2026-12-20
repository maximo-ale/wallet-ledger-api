import { apiRequest } from './apiClient';
import type { Login, Register, UserWithTokenAndAccount } from './interfaces';
import { setAccessToken } from './tokenStore';

export const register = async(data: Register): Promise<UserWithTokenAndAccount> => {
    const result = await apiRequest<UserWithTokenAndAccount>('/user/register', {
        method: 'POST',
        body: data,
        credentials: 'include',
    });
    setAccessToken(result.token);
    return result;
}

export const login = async(data: Login): Promise<string> => {
    const token = await apiRequest<string>('/user/login', {
        method: 'POST',
        body: data,
        credentials: 'include',
    });
    setAccessToken(token);
    return token;
}

export const logout = async(): Promise<void> => {
    await apiRequest<void>('/user/logout', {
        method: 'POST',
        credentials: 'include',
    });
    setAccessToken(null);
};
