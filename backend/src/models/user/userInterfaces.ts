import { AccountData } from '../accounts/accountInterface.js';

export interface Register {
    name: string,
    email: string,
    role: 'user' | 'admin',
    password: string,
}

export interface Login {
    nameOrEmail: string,
    password: string,
}

export interface UserData {
    userId: string,
    name: string,
    email: string,
    role: 'user' | 'admin',
}

export interface UserDataWithAccount extends UserData{
    account: AccountData,
}


export interface Token {
    token: string,
}

export interface UserDataWithPassword extends UserData {
    password: string,    
}

export interface UserWithToken extends UserData {
    token: string,
}

export interface UserWithTokenAndAccount extends UserWithToken {
    account: AccountData,
}