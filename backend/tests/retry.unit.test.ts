import { getDelay, isRetryableError, withRetry } from '../src/utils/retry.js';
import { jest } from '@jest/globals';

interface RetrayableError {
    caseName: string,
    error: unknown,
    expected: boolean,
}

interface DelayTestCase {
    caseName: string,
    attempt: number,
    randomReturn: number,
    expected: number,
}

describe('isRetrayableError', () => {
    const testCases: RetrayableError[] = [
        {
            caseName: 'Serialization failure',
            error: { code: '40001' },
            expected: true,
        },
        {
            caseName: 'Deadlock detected',
            error: { code: '40P01' },
            expected: true,
        },
        {
            caseName: 'Lock not available',
            error: { code: '55P03' },
            expected: true,
        },
        {
            caseName: 'Unique constraint violation',
            error: { code: '23505' },
            expected: false,
        },
        {
            caseName: 'Check constraint violation',
            error: { code: '23514' },
            expected: false,
        },
        {
            caseName: 'Object without error code',
            error: {},
            expected: false,
        },
        {
            caseName: 'Generic JavaScript error',
            error: new Error('Unexpected Error'),
            expected: false,
        },
        {
            caseName: 'Null error',
            error: null,
            expected: false,
        },
        {
            caseName: 'Undefined error',
            error: undefined,
            expected: false,
        },
        {
            caseName: 'Retryable error code as a string',
            error: '40001',
            expected: false,
        },
    ];

    it.each(testCases)('$caseName', ({
        error,
        expected,
    }) => {
        expect(isRetryableError(error)).toBe(expected);
    });
});

describe('getDelay', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    const testCases: DelayTestCase[] = [
        {
            caseName: 'First attempt without jitter',
            attempt: 1,
            randomReturn: 0,
            expected: 50,
        },
        {
            caseName: 'Second attempt without jitter',
            attempt: 2,
            randomReturn: 0,
            expected: 100,
        },
        {
            caseName: 'Third attempt without jitter',
            attempt: 3,
            randomReturn: 0,
            expected: 200,
        },
        {
            caseName: 'First attempt with jitter',
            attempt: 1,
            randomReturn: 0.5,
            expected: 62,
        },
        {
            caseName: 'Second attempt with jitter',
            attempt: 2,
            randomReturn: 0.5,
            expected: 112,
        },
        {
            caseName: 'Third attempt with maximum jitter',
            attempt: 3,
            randomReturn: 0.999,
            expected: 224,
        },
    ];

    it.each(testCases)('$caseName', ({
        attempt,
        randomReturn,
        expected,
    }) => {
        jest.spyOn(Math, 'random').mockReturnValue(randomReturn);

        expect(getDelay(attempt)).toBe(expected)
    });
});

describe('withRetry', () => {
    const retryableError = { code: '40001' };
    const nonRetryableError = { code: '23505' };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(Math, 'random').mockReturnValue(0);
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });


    it('should return the result on the first attempt', async () => {
        const operation = jest.fn<() => Promise<string>>().mockResolvedValueOnce('success');
        
        await expect(withRetry(operation)).resolves.toBe('success');
        
        expect(operation).toHaveBeenCalledTimes(1);
    });
    
    it('should not retry non-retryable errors', async () => {

        const operation = jest.fn<() => Promise<string>>().mockRejectedValueOnce(nonRetryableError);

        await expect(withRetry(operation)).rejects.toBe(nonRetryableError);

        expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should retry a retryable error and return the result', async () => {
        const operation = jest.fn<() => Promise<string>>()
            .mockRejectedValueOnce(retryableError)
            .mockResolvedValueOnce('success');
        
        const promise = withRetry(operation);

        expect(operation).toHaveBeenCalledTimes(1);
        
        await jest.advanceTimersByTimeAsync(49);
        
        expect(operation).toHaveBeenCalledTimes(1);

        await jest.advanceTimersByTimeAsync(1);

        expect(operation).toHaveBeenCalledTimes(2);

        await expect(promise).resolves.toBe('success');
    });

    it('should retry twice before returning the result', async () => {
        const operation = jest.fn<() => Promise<string>>()
            .mockRejectedValueOnce(retryableError)
            .mockRejectedValueOnce(retryableError)
            .mockResolvedValueOnce('success');

        const promise = withRetry(operation);

        expect(operation).toHaveBeenCalledTimes(1);
        
        await jest.advanceTimersByTimeAsync(49);
        
        expect(operation).toHaveBeenCalledTimes(1);
        
        await jest.advanceTimersByTimeAsync(1);
        
        expect(operation).toHaveBeenCalledTimes(2);
        
        await jest.advanceTimersByTimeAsync(99);
        
        expect(operation).toHaveBeenCalledTimes(2);
        
        await jest.advanceTimersByTimeAsync(1);
        
        expect(operation).toHaveBeenCalledTimes(3);

        await expect(promise).resolves.toBe('success');
    });

    it('should throw the last error when all attempts fail', async () => {
        const firstError = { code: '40001' };
        const secondError = { code: '40P01' };
        const thirdError = { code: '55P03' };

        const operation = jest.fn<() => Promise<string>>()
            .mockRejectedValueOnce(firstError)
            .mockRejectedValueOnce(secondError)
            .mockRejectedValueOnce(thirdError);

        const promise = withRetry(operation);

        const assertion = expect(promise).rejects.toBe(thirdError);

        await jest.advanceTimersByTimeAsync(150);

        expect(operation).toHaveBeenCalledTimes(3);

        expect(jest.getTimerCount()).toBe(0);

        await assertion;
    });

    it('should stop retrying when a non-retryable error occurs', async () => {
        const operation = jest.fn<() => Promise<string>>()
            .mockRejectedValueOnce(retryableError)
            .mockRejectedValueOnce(nonRetryableError);

        const promise = withRetry(operation);

        const assertion = expect(promise).rejects.toBe(nonRetryableError);

        expect(operation).toHaveBeenCalledTimes(1);
        
        await jest.advanceTimersByTimeAsync(50);
        
        expect(operation).toHaveBeenCalledTimes(2);
        
        expect(jest.getTimerCount()).toBe(0);

        await assertion;
    });

    it('should respect the configured maximum number of attempts', async () => {
        const attempts = 7;

        const operation = jest.fn<() => Promise<string>>()
            .mockRejectedValue(retryableError);

        const promise = withRetry(operation, attempts);

        const assertion = expect(promise).rejects.toBe(retryableError);

        for (let i = 1; i <= attempts; i++){
            expect(operation).toHaveBeenCalledTimes(i);
            
            await jest.advanceTimersByTimeAsync(50 * (2 ** (i - 1)));
        }

        expect(operation).toHaveBeenCalledTimes(attempts);

        expect(jest.getTimerCount()).toBe(0);
        
        await assertion;
    });
});