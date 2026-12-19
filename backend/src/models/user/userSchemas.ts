import { z } from 'zod';

export const registerSchema = z.object({
    name: z.string().min(3, 'Name must be at least 3 characters long').max(15, 'Name too long.'),
    email: z.email(),
    password: z.string().min(6).refine(
        password => Buffer.byteLength(password, 'utf8') <= 72,
        'Password must not exceed 72 UTF-8 bytes',
    ),
    role: z.enum(['user', 'admin']).optional(),
});

export const loginSchema = z.object({
    nameOrEmail: z.string(),
    password: z.string().min(2).max(255),
});

export const userIdSchema = z.object({
    userId: z.uuid(),
});
