import { z } from 'zod';

export const transactionSchema = z.object({
    amount: z.number().min(1).max(100000),
});

export const accountIdSchema = z.object({
    accountId: z.uuid(),
});