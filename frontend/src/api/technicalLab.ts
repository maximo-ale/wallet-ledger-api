import { myAccount } from './accounts';
import { apiRequestRaw, type RawApiResponse } from './apiClient';

export interface LabResponseDetails {
    body: unknown;
    ok: boolean;
    status: number;
}

export interface DuplicateIdempotencyKeyResult {
    actualIncrease: number;
    balanceIncreasedOnce: boolean;
    expectedIncrease: number;
    finalStatus: number;
    requestsSent: number;
    responses: LabResponseDetails[];
}

export interface DifferentBodyResult {
    conflictDetected: boolean;
    firstStatus: number;
    responses: LabResponseDetails[];
    secondStatus: number;
}

export interface ConcurrentDepositsResult {
    actualIncrease: number;
    expectedIncrease: number;
    pass: boolean;
    requestsSent: number;
    responses: LabResponseDetails[];
    successfulResponses: number;
}

const DUPLICATE_AMOUNT = 10;
const DIFFERENT_BODY_FIRST_AMOUNT = 10;
const DIFFERENT_BODY_SECOND_AMOUNT = 11;
const CONCURRENT_DEPOSIT_AMOUNT = 5;
const CONCURRENT_DEPOSIT_COUNT = 3;

const toCents = (amount: number) => Math.round(amount * 100);

const fromCents = (amount: number) => amount / 100;

const createLabKey = (name: string) => `lab-${name}-${crypto.randomUUID()}`;

const getCurrentBalance = async(token: string): Promise<number> => {
    const account = await myAccount(token);

    if (!account) {
        throw new Error('Account could not be loaded for the lab check.');
    }

    return account.balance;
};

const sendDeposit = async(
    token: string,
    amount: number,
    idempotencyKey: string,
): Promise<RawApiResponse<unknown>> => (
    apiRequestRaw('/transaction/deposit', {
        body: { amount },
        idempotencyKey,
        method: 'POST',
        token,
    })
);

const toDetails = (response: RawApiResponse<unknown>): LabResponseDetails => ({
    body: response.data,
    ok: response.ok,
    status: response.status,
});

export const runDuplicateIdempotencyKeyCheck = async(token: string): Promise<DuplicateIdempotencyKeyResult> => {
    const beforeBalance = await getCurrentBalance(token);
    const idempotencyKey = createLabKey('duplicate');
    const firstResponse = await sendDeposit(token, DUPLICATE_AMOUNT, idempotencyKey);
    const secondResponse = await sendDeposit(token, DUPLICATE_AMOUNT, idempotencyKey);
    const afterBalance = await getCurrentBalance(token);
    const actualIncreaseInCents = toCents(afterBalance) - toCents(beforeBalance);
    const expectedIncreaseInCents = toCents(DUPLICATE_AMOUNT);

    return {
        actualIncrease: fromCents(actualIncreaseInCents),
        balanceIncreasedOnce: actualIncreaseInCents === expectedIncreaseInCents,
        expectedIncrease: DUPLICATE_AMOUNT,
        finalStatus: secondResponse.status,
        requestsSent: 2,
        responses: [firstResponse, secondResponse].map(toDetails),
    };
};

export const runDifferentBodyCheck = async(token: string): Promise<DifferentBodyResult> => {
    const idempotencyKey = createLabKey('different-body');
    const firstResponse = await sendDeposit(token, DIFFERENT_BODY_FIRST_AMOUNT, idempotencyKey);
    const secondResponse = await sendDeposit(token, DIFFERENT_BODY_SECOND_AMOUNT, idempotencyKey);

    return {
        conflictDetected: !secondResponse.ok && secondResponse.status === 409,
        firstStatus: firstResponse.status,
        responses: [firstResponse, secondResponse].map(toDetails),
        secondStatus: secondResponse.status,
    };
};

export const runConcurrentDepositsCheck = async(token: string): Promise<ConcurrentDepositsResult> => {
    const beforeBalance = await getCurrentBalance(token);
    const responses = await Promise.all(
        Array.from({ length: CONCURRENT_DEPOSIT_COUNT }, () => (
            sendDeposit(token, CONCURRENT_DEPOSIT_AMOUNT, createLabKey('concurrent'))
        )),
    );
    const afterBalance = await getCurrentBalance(token);
    const successfulResponses = responses.filter((response) => response.ok).length;
    const expectedIncrease = successfulResponses * CONCURRENT_DEPOSIT_AMOUNT;
    const actualIncreaseInCents = toCents(afterBalance) - toCents(beforeBalance);
    const expectedIncreaseInCents = toCents(expectedIncrease);

    return {
        actualIncrease: fromCents(actualIncreaseInCents),
        expectedIncrease,
        pass: actualIncreaseInCents === expectedIncreaseInCents,
        requestsSent: CONCURRENT_DEPOSIT_COUNT,
        responses: responses.map(toDetails),
        successfulResponses,
    };
};
