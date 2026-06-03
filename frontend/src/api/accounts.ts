import { apiRequest } from './apiClient';
import type { Account, AccountResponse } from './interfaces';

export const myAccount = async(token: string | null): Promise<Account | null> => {
    if (!token) return null;

    const data = await apiRequest<AccountResponse>('/account/me', {
        method: 'GET',
        token: token ?? undefined,
    });

    return data.account;
}
