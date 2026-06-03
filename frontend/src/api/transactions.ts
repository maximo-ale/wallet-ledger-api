import { apiRequest } from './apiClient'
import type { TransactionData, TransactionListResponse, TransactionResponse } from './interfaces'

interface DepositBody {
    amount: number,
}

interface TransferBody {
    amount: number,
}

const withRequestedAmount = (transaction: TransactionData, amount: number): TransactionData => ({
    ...transaction,
    amount,
});

const normalizeTransaction = (transaction: TransactionData): TransactionData => ({
    ...transaction,
    amount: Number(transaction.amount),
});

export const deposit = async(token: string | null, body: DepositBody): Promise<TransactionData> => {
    const data = await apiRequest<TransactionResponse>("/transaction/deposit", {
        method: 'POST',
        body,
        token: token ?? undefined,
        idempotencyKey: crypto.randomUUID(),
    });

    return withRequestedAmount(data.transaction, body.amount);
}

export const transfer = async(
    token: string | null,
    accountId: string,
    body: TransferBody,
): Promise<TransactionData> => {
    const data = await apiRequest<TransactionResponse>(`/transaction/transfer/${accountId}`, {
        method: 'POST',
        token: token ?? undefined,
        body,
        idempotencyKey: crypto.randomUUID(),
    });

    return withRequestedAmount(data.transaction, body.amount);
}

export const getMyOutgoingTransactions = async(token: string | null): Promise<TransactionData[]> => {
    const data = await apiRequest<TransactionListResponse>('/transaction/myOutgoing', {
        method: 'GET',
        token: token ?? undefined,
    });

    return data.transactions.map(normalizeTransaction);
}

export const getMyIncomingTransactions = async(token: string | null): Promise<TransactionData[]> => {
    const data = await apiRequest<TransactionListResponse>('/transaction/myIncoming', {
        method: 'GET',
        token: token ?? undefined,
    });

    return data.transactions.map(normalizeTransaction);
}
