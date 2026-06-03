import type { BackendError, ValidationError } from './interfaces';

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
    method: HttpMethod;
    body?: unknown;
    idempotencyKey?: string;
    token?: string;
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

export const apiRequestRaw = async<T = unknown>(path: string, options: RequestOptions): Promise<RawApiResponse<T>> => {
    const { method, body, idempotencyKey, token } = options;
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
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const data = await parseJson(res);

    return {
        data: data as T,
        ok: res.ok,
        status: res.status,
    };
}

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
