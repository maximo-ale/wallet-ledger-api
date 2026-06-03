export interface Register {
    name: string;
    email: string;
    password: string;
    role?: 'user' | 'admin';
}

export interface Login {
    nameOrEmail: string;
    password: string;
}

export interface UserData {
    userId: string;
    name: string;
    email: string;
    role: 'user' | 'admin';
}

export interface Account {
    accountId: string;
    userId: string;
    balance: number;
}

export interface LoginResponse {
    name: string;
    email: string;
    account: Account;
}

export interface UserWithToken extends UserData {
    token: string;
}

export interface UserWithTokenAndAccount extends UserWithToken {
    account: Account;
}

export interface BackendError {
    kind: 'Backend';
    message: string;
    code?: string | number;
}

export interface ValidationError {
    kind: 'Validation';
    message: string;
    errors: Record<string, string[]>;
    formErrors: string[];
}

export interface TransactionData {
    transactionId: string;
    fromAccountId?: string;
    toAccountId: string;
    amount: number;
    type: 'transference' | 'deposit' | 'withdraw';
    status: 'success' | 'failed';
    transactionDate: string;
}

export interface AccountResponse {
    account: Account;
}

export interface TransactionResponse {
    transaction: TransactionData;
}

export interface TransactionListResponse {
    transactions: TransactionData[];
}
