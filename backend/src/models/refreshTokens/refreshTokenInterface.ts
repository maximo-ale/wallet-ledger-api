export interface CreateRefreshTokenSession {
    userId: string;
    familyId: string;
    familyExpiresAt: Date;
    tokenHash: string;
    expiresAt: Date;
}

export interface RefreshTokenSession extends CreateRefreshTokenSession {
    sessionId: string;
    createdAt: Date;
    consumedAt: Date | null;
    revokedAt: Date | null;
}
