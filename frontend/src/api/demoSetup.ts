import { myAccount } from './accounts';
import { login, register } from './auth';
import type { Account, Register } from './interfaces';

interface DemoCredentials extends Register {
    email: string;
    name: string;
    password: string;
}

export interface DemoSetupUserDetails {
    email: string;
    name: string;
}

export interface DemoSetupDetails {
    recipient: DemoSetupUserDetails;
    recipientAccountId: string;
    sender: DemoSetupUserDetails;
}

export interface DemoSetupResult {
    details: DemoSetupDetails;
    senderAccount: Account;
    senderToken: string;
}

const DEMO_PASSWORD = 'demo-pass-123';

const createSuffix = () => {
    const timestamp = Date.now().toString(36).slice(-6);
    const random = crypto.randomUUID().slice(0, 4);

    return `${timestamp}${random}`;
};

const createDemoCredentials = (role: 'sender' | 'recipient', suffix: string): DemoCredentials => {
    const shortRole = role === 'sender' ? 's' : 'r';
    const name = `demo-${shortRole}-${suffix.slice(0, 6)}`;

    return {
        email: `demo-${role}-${suffix}@example.com`,
        name,
        password: DEMO_PASSWORD,
    };
};

export const createDemoUsers = async(): Promise<DemoSetupResult> => {
    const suffix = createSuffix();
    const senderCredentials = createDemoCredentials('sender', suffix);
    const recipientCredentials = createDemoCredentials('recipient', suffix);

    const sender = await register(senderCredentials);
    const recipient = await register(recipientCredentials);
    const senderToken = await login({
        nameOrEmail: senderCredentials.email,
        password: senderCredentials.password,
    });

    const recipientAccount = await myAccount(recipient.token);

    if (!recipientAccount) {
        throw new Error('Demo recipient account could not be loaded.');
    }

    return {
        details: {
            recipient: {
                email: recipient.email,
                name: recipient.name,
            },
            recipientAccountId: recipientAccount.accountId,
            sender: {
                email: sender.email,
                name: sender.name,
            },
        },
        senderAccount: sender.account,
        senderToken,
    };
};
