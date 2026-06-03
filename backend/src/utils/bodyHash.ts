import crypto from 'crypto';

export const hashBody = (payload: unknown): string => {
    return crypto
        .createHash('sha256')
        .update(JSON.stringify(payload))
        .digest('hex');
}