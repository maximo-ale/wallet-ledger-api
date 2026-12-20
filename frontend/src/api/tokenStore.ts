let accessToken: string | null = null;
let sessionVersion = 0;
const listeners = new Set<() => void>();

export const getAccessToken = (): string | null => accessToken;
export const getSessionVersion = (): number => sessionVersion;

export const setAccessToken = (token: string | null, preserveSession = false): void => {
    if (!preserveSession) sessionVersion++;
    accessToken = token;
    listeners.forEach((listener) => listener());
};

export const subscribeToAccessToken = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
