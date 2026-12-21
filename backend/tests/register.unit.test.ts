import { jest } from '@jest/globals';

const hash = jest.fn<(password: string, rounds: number) => Promise<string>>();
const client = { query: jest.fn(), release: jest.fn() };
const connect = jest.fn(async () => client);
const user = { userId: 'user-id', name: 'new-user', email: 'user@example.com', role: 'user' };
const account = { accountId: 'account-id', userId: user.userId, balance: 0 };
const insertUser = jest.fn(async () => user);
const createAccount = jest.fn(async () => account);
const createSession = jest.fn();

jest.unstable_mockModule('bcrypt', () => ({ default: { hash } }));
jest.unstable_mockModule('../src/config/config.js', () => ({ default: { connect } }));
jest.unstable_mockModule('../src/models/user/userRepository.js', () => ({ register: insertUser }));
jest.unstable_mockModule('../src/models/accounts/accountRepository.js', () => ({ createAccount }));
jest.unstable_mockModule('../src/models/refreshTokens/refreshTokenRepository.js', () => ({ createSession }));
jest.unstable_mockModule('../src/utils/tokenGenerator.js', () => ({ generateToken: () => 'access-token' }));

const { register } = await import('../src/models/user/userService.js');
const data = { name: user.name, email: user.email, password: 'password123', role: 'user' } as const;

it('waits for hashing to finish before acquiring a database client', async () => {
    let finishHash!: (value: string) => void;
    hash.mockReturnValueOnce(new Promise(resolve => { finishHash = resolve; }));

    const registration = register(data);
    const connectionsWhileHashing = connect.mock.calls.length;

    finishHash('hashed-password');
    await expect(registration).resolves.toMatchObject({ ...user, account });

    expect(hash).toHaveBeenCalledWith(data.password, 10);
    expect(connectionsWhileHashing).toBe(0);
    expect(insertUser).toHaveBeenCalledWith(client, { ...data, role: 'user', password: 'hashed-password' });
    expect(createAccount).toHaveBeenCalledWith(client, { userId: user.userId });
    expect(createSession).toHaveBeenCalledWith(client, expect.objectContaining({ userId: user.userId }));
    expect(client.query.mock.calls).toEqual([['BEGIN'], ['COMMIT']]);
    expect(client.release).toHaveBeenCalledTimes(1);
});

it('skips acquiring a database client if hashing fails', async () => {
    const error = new Error('Hashing failed');
    hash.mockRejectedValueOnce(error);

    await expect(register(data)).rejects.toBe(error);
    expect(connect).not.toHaveBeenCalled();
});
