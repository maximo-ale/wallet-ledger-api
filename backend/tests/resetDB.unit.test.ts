import { jest } from '@jest/globals';
import pool from '../src/config/config.js';
import { cleanDB, resetDB } from '../src/utils/resetDB.js';
import { NotAuthorizedError } from '../src/utils/errors.js';
import { PoolClient } from 'pg';

const originalEnvironment = process.env.ENVIRONMENT;

describe("Destructive commands protection", () => {

    afterEach(() => {
        jest.restoreAllMocks();

        if (originalEnvironment === undefined){
            delete process.env.ENVIRONMENT;
        } else {
            process.env.ENVIRONMENT = originalEnvironment;
        }
    });

    it('should not reset the database if the environment is "dev"', async() => {
        process.env.ENVIRONMENT = 'dev';
        const spy = jest.spyOn(pool, "connect").mockImplementation(() => {
            throw new Error('Unexpected connection');
        });

        await expect(resetDB()).rejects.toThrow(NotAuthorizedError);

        expect(spy).not.toHaveBeenCalled();
    });

    it('should not clean the database if the environment is "dev"', async() => {
        process.env.ENVIRONMENT = 'dev';
        const spy = jest.spyOn(pool, "connect").mockImplementation(() => {
            throw new Error('Unexpected connection');
        });

        await expect(cleanDB()).rejects.toThrow(NotAuthorizedError);

        expect(spy).not.toHaveBeenCalled();
    });

    it(`should not reset the wrong database`, async() => {
        process.env.ENVIRONMENT = 'test';

        const fakeClient = {
            query: jest.fn().mockImplementation(async() => {
                return {
                    rows: [
                        {
                            current_database: 'wallet_db',
                            current_user: 'wallet_test',
                        },
                    ],
                };
            }),
            release: jest.fn(),
        };

        const spy = jest.spyOn(pool, "connect").mockImplementation(async() => {
            return fakeClient as unknown as PoolClient;
        });

        await expect(resetDB()).rejects.toThrow(NotAuthorizedError);
        expect(fakeClient.query).toHaveBeenCalledTimes(1);
        expect(fakeClient.release).toHaveBeenCalledTimes(1);

        expect(spy).toHaveBeenCalledTimes(1);
        expect(fakeClient.query).toHaveBeenCalledWith(
            expect.stringContaining('SELECT current_database(), current_user')
        );
    });

    it(`should not reset with an invalid user`, async() => {
        process.env.ENVIRONMENT = 'test';

        const fakeClient = {
            query: jest.fn().mockImplementation(async() => {
                return {
                    rows: [
                        {
                            current_database: 'wallet_test_db',
                            current_user: 'postgres_test',
                        },
                    ],
                };
            }),
            release: jest.fn(),
        };

        const spy = jest.spyOn(pool, "connect").mockImplementation(async() => {
            return fakeClient as unknown as PoolClient;
        });

        await expect(resetDB()).rejects.toThrow(NotAuthorizedError);
        expect(fakeClient.query).toHaveBeenCalledTimes(1);
        expect(fakeClient.release).toHaveBeenCalledTimes(1);

        expect(spy).toHaveBeenCalledTimes(1);
        expect(fakeClient.query).toHaveBeenCalledWith(
            expect.stringContaining('SELECT current_database(), current_user')
        );
    });

    it(`should reset the database with valid database and user`, async() => {
        process.env.ENVIRONMENT = 'test';

        const fakeClient = {
            query: jest.fn().mockImplementation(async() => {
                return {
                    rows: [
                        {
                            current_database: 'wallet_test_db',
                            current_user: 'wallet_test',
                        },
                    ],
                };
            }),
            release: jest.fn(),
        };

        const spy = jest.spyOn(pool, "connect").mockImplementation(async() => {
            return fakeClient as unknown as PoolClient;
        });

        await expect(resetDB()).resolves.toBeUndefined();
        
        expect(fakeClient.query).toHaveBeenCalledTimes(2);
        expect(fakeClient.query).toHaveBeenNthCalledWith(1,
            expect.stringContaining('SELECT current_database(), current_user')
        );
        expect(fakeClient.query).toHaveBeenNthCalledWith(2, 
            expect.stringContaining('DROP TABLE IF EXISTS')
        );

        expect(fakeClient.release).toHaveBeenCalledTimes(1);

        expect(spy).toHaveBeenCalledTimes(1);
    });
});