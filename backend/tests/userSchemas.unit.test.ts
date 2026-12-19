import { registerSchema } from '../src/models/user/userSchemas.js';

describe('registration password validation', () => {
    it.each([
        { caseName: 'rejects 5 characters', password: '12345', valid: false },
        { caseName: 'accepts 6 characters', password: '123456', valid: true },
        { caseName: 'accepts 72 ASCII bytes', password: 'a'.repeat(72), valid: true },
        { caseName: 'rejects 73 ASCII bytes', password: 'a'.repeat(73), valid: false },
        { caseName: 'accepts 72 UTF-8 bytes', password: 'é'.repeat(36), valid: true },
        { caseName: 'rejects 73 UTF-8 bytes', password: 'é'.repeat(36) + 'a', valid: false },
    ])('$caseName', ({ password, valid }) => {
        const result = registerSchema.safeParse({
            name: 'user1',
            email: 'user1@example.com',
            password,
        });

        expect(result.success).toBe(valid);
    });
});
