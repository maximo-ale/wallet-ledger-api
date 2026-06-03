export interface CreateIdempotency {
    userId: string,
    key: string,
    reqHash: string,
}

export interface IdempotencyData {
    idempotencyId: string,
    userId: string,
    key: string,
    reqHash: string,
    body: unknown,
    createdAt: Date,
    updatedAt: Date,
    status: PossibleStatuses,
}

export interface GetIdempotency {
    userId: string,
    key: string,
}

type PossibleStatuses = 'processing' | 'completed';