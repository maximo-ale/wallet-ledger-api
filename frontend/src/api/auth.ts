import { apiRequest } from './apiClient';
import type { Login, Register, UserWithTokenAndAccount } from './interfaces';

export const register = async(data: Register): Promise<UserWithTokenAndAccount> => {
    return await apiRequest<UserWithTokenAndAccount>('/user/register', {
        method: 'POST',
        body: data,
    });
}

export const login = async(data: Login): Promise<string> => {
    return await apiRequest<string>('/user/login', {
        method: 'POST',
        body: data,
    });
}
