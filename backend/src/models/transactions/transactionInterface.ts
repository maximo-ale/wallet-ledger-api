export interface CreateTransaction {
    amount: number,
    fromAccountId?: string,
    toAccountId: string,
    type: 'transference' | 'deposit' | 'withdraw',
}

export interface DepositServiceData {
    userId: string,
    amount: number,
    key: string,
}

export interface TransferenceServiceData {
    userId: string,
    amount: number,
    toAccountId: string,
    key: string,
}

export interface TransactionData {
    transactionId: string,
    fromAccountId?: string,
    toAccountId: string,
    amount: number,
    type: 'transference' | 'deposit' | 'withdraw',
    status: 'success' | 'failed',
    transactionDate: Date,
}