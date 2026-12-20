import type { BackendError, ValidationError } from './interfaces';
import { getAccessToken, getSessionVersion, setAccessToken } from './tokenStore';

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
    method: HttpMethod;
    body?: unknown;
    idempotencyKey?: string;
    token?: string;
    credentials?: RequestCredentials;
}

export interface RawApiResponse<T = unknown> {
    data: T;
    ok: boolean;
    status: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
    typeof value === 'object' && value !== null
);

const parseJson = async(res: Response): Promise<unknown> => {
    const text = await res.text();

    if (!text) return null;

    try {
        return JSON.parse(text) as unknown;
    } catch {
        return text;
    }
};

const toStringArray = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];

    return value.map((item) => String(item));
};

const toFieldErrors = (value: unknown): Record<string, string[]> => {
    if (!isRecord(value)) return {};

    return Object.entries(value).reduce<Record<string, string[]>>((acc, [field, messages]) => {
        acc[field] = Array.isArray(messages) ? messages.map((message) => String(message)) : [String(messages)];

        return acc;
    }, {});
};

const toMessage = (value: unknown, fallback: string): string => (
    typeof value === 'string' && value.trim() !== '' ? value : fallback
);

const toErrorCode = (value: unknown, fallback: number): string | number => {
    if (typeof value === 'string' || typeof value === 'number') return value;

    return fallback;
};

const sendRequest = async<T = unknown>(path: string, options: RequestOptions): Promise<RawApiResponse<T>> => {
    const { method, body, idempotencyKey, token = getAccessToken(), credentials } = options;
    const headers: HeadersInit = {};

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    if (token){
        headers.Authorization = `Bearer ${token}`;
    }

    if (idempotencyKey){
        headers['Idempotency-Key'] = idempotencyKey;
    }

    const res = await fetch(`${API_URL}${path}`, {
        method,
        headers,
        credentials,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const data = await parseJson(res);

    return {
        data: data as T,
        ok: res.ok,
        status: res.status,
    };
}

let refreshRequest: Promise<string | null> | null = null;

export const refreshAccessToken = (): Promise<string | null> => {
    if (refreshRequest) return refreshRequest;

    const sessionVersion = getSessionVersion();
    refreshRequest = (async() => {
        try {
            const response = await sendRequest<string>('/user/refresh', {
                method: 'POST',
                credentials: 'include',
            });
            if (!response.ok || typeof response.data !== 'string' || !response.data) {
                throw new Error('Session renewal failed');
            }
            if (getSessionVersion() === sessionVersion) setAccessToken(response.data, true);
        } catch {
            if (getSessionVersion() === sessionVersion) setAccessToken(null);
        } finally {
            refreshRequest = null;
        }
        return getAccessToken();
    })();

    return refreshRequest;
};

export const apiRequestRaw = async<T = unknown>(path: string, options: RequestOptions): Promise<RawApiResponse<T>> => {
    const sessionVersion = getSessionVersion();
    const token = options.token ?? getAccessToken();
    const canRenew = Boolean(token) && token === getAccessToken() &&
        !['/user/login', '/user/register', '/user/refresh', '/user/logout'].includes(path);
    const response = await sendRequest<T>(path, { ...options, token: token ?? undefined });
    if (response.status !== 401 || !canRenew || getSessionVersion() !== sessionVersion) return response;

    // A concurrent request may already have renewed or cleared this session.
    const renewedToken = getAccessToken() === token ? await refreshAccessToken() : getAccessToken();
    if (!renewedToken || getSessionVersion() !== sessionVersion) return response;

    const retry = await sendRequest<T>(path, { ...options, token: renewedToken });
    if (retry.status === 401 && getAccessToken() === renewedToken) setAccessToken(null);
    return retry;
};

export const apiRequest = async<T>(path: string, options: RequestOptions): Promise<T> => {
    const { data, ok, status } = await apiRequestRaw(path, options);
    
    if (!ok){
        const payload = isRecord(data) ? data : {};

        if ('errors' in payload || 'formErrors' in payload){
            const validationError: ValidationError = {
                kind: 'Validation',
                message: toMessage(payload.message, 'Invalid data'),
                errors: toFieldErrors(payload.errors),
                formErrors: toStringArray(payload.formErrors),
            };

            throw validationError;
        }

        const backendError: BackendError = {
            kind: 'Backend',
            message: toMessage(payload.message, `Request failed with status ${status}`),
            code: toErrorCode(payload.code, status),
        };

        throw backendError;
    }

    return data as T;
}
