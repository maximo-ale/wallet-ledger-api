import { z } from 'zod';

export const userIdSchema = z.object({
    userId: z.uuid(),
});

export const accountIdSchema = z.object({
    accountId: z.uuid(),
});