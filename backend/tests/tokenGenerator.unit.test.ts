import JWT from 'jsonwebtoken';
import { generateToken } from '../src/utils/tokenGenerator.js';

const originalSecret = process.env.JWT_SECRET;

afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
});

it.each(['user', 'admin'] as const)('includes the user, %s role, and session family and expires after 15 minutes', role => {
    process.env.JWT_SECRET = 'token-unit-test-secret';
    const token = generateToken('user-id', role, 'family-id');
    const claims = JWT.verify(token, process.env.JWT_SECRET) as JWT.JwtPayload;
    expect(claims).toMatchObject({ userId: 'user-id', role, familyId: 'family-id' });
    expect(claims.exp! - claims.iat!).toBe(900);
    expect(() => JWT.verify(token, process.env.JWT_SECRET!, { clockTimestamp: claims.iat! + 899 })).not.toThrow();
    expect(() => JWT.verify(token, process.env.JWT_SECRET!, { clockTimestamp: claims.iat! + 900 })).toThrow(JWT.TokenExpiredError);
});
