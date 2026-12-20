import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { myAccount } from '../api/accounts';
import { refreshAccessToken } from '../api/apiClient';
import { logout } from '../api/auth';
import { getAccessToken, setAccessToken, subscribeToAccessToken } from '../api/tokenStore';
import type { DemoSetupDetails, DemoSetupResult } from '../api/demoSetup';
import type { Account, UserWithTokenAndAccount } from '../api/interfaces';
import { AccountPanel } from '../components/app/AccountPanel';
import { DepositForm } from '../components/app/DepositForm';
import { LoginForm } from '../components/app/LoginForm';
import { MiniTechnicalLab } from '../components/app/MiniTechnicalLab';
import { QuickDemoSetup } from '../components/app/QuickDemoSetup';
import { RegisterForm } from '../components/app/RegisterForm';
import { TransactionHistory } from '../components/app/TransactionHistory';
import { TransferForm } from '../components/app/TransferForm';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { getRequestErrorMessage } from '../utils/requestErrorHandler';

const DEMO_SETUP_STORAGE_KEY = 'digital-wallet-api-demo-setup';

type ActiveSection = 'wallet' | 'history' | 'lab';

const isDemoUserDetails = (value: unknown): value is DemoSetupDetails['sender'] => (
    typeof value === 'object' &&
    value !== null &&
    'email' in value &&
    'name' in value &&
    typeof value.email === 'string' &&
    typeof value.name === 'string'
);

const isDemoSetupDetails = (value: unknown): value is DemoSetupDetails => (
    typeof value === 'object' &&
    value !== null &&
    'recipient' in value &&
    'recipientAccountId' in value &&
    'sender' in value &&
    isDemoUserDetails(value.recipient) &&
    isDemoUserDetails(value.sender) &&
    typeof value.recipientAccountId === 'string'
);

const getStoredDemoSetup = (): DemoSetupDetails | null => {
    if (typeof window === 'undefined') return null;

    const storedValue = window.localStorage.getItem(DEMO_SETUP_STORAGE_KEY);
    if (!storedValue) return null;

    try {
        const parsedValue: unknown = JSON.parse(storedValue);

        return isDemoSetupDetails(parsedValue) ? parsedValue : null;
    } catch {
        return null;
    }
};

export const AppPage = () => {
    const token = useSyncExternalStore(subscribeToAccessToken, getAccessToken);
    const [account, setAccount] = useState<Account | null>(null);
    const [accountError, setAccountError] = useState('');
    const [accountLoading, setAccountLoading] = useState(Boolean(token));
    const [activeSection, setActiveSection] = useState<ActiveSection>('wallet');
    const [demoSetup, setDemoSetup] = useState<DemoSetupDetails | null>(() => getStoredDemoSetup());
    const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
    const [sessionMessage, setSessionMessage] = useState('');
    const [logoutError, setLogoutError] = useState('');
    const [loggingOut, setLoggingOut] = useState(false);
    const [restoringSession, setRestoringSession] = useState(() => !getAccessToken());

    useEffect(() => {
        let ignore = false;
        const restoration = getAccessToken() ? Promise.resolve() : refreshAccessToken();
        void restoration.then(() => {
            if (!ignore) setRestoringSession(false);
        });
        return () => { ignore = true; };
    }, []);

    const isAuthenticated = Boolean(token);

    const persistToken = (nextToken: string | null) => {
        setAccessToken(nextToken);
        setAccountLoading(Boolean(nextToken));
    };

    const persistDemoSetup = (details: DemoSetupDetails) => {
        setDemoSetup(details);
        window.localStorage.setItem(DEMO_SETUP_STORAGE_KEY, JSON.stringify(details));
    };

    const clearDemoSetup = () => {
        setDemoSetup(null);
        window.localStorage.removeItem(DEMO_SETUP_STORAGE_KEY);
    };

    const refreshAccount = useCallback(async(activeToken = token) => {
        if (!activeToken) {
            setAccount(null);
            setAccountError('');
            return null;
        }

        setAccountLoading(true);
        setAccountError('');

        try {
            const nextAccount = await myAccount(activeToken);
            setAccount(nextAccount);
            return nextAccount;
        } catch (err) {
            setAccountError(getRequestErrorMessage(err));
            return null;
        } finally {
            setAccountLoading(false);
        }
    }, [token]);

    useEffect(() => {
        if (!token) return undefined;

        let ignore = false;

        void myAccount(token)
            .then((nextAccount) => {
                if (ignore) return;

                setAccount(nextAccount);
                setAccountError('');
            })
            .catch((err: unknown) => {
                if (ignore) return;

                setAccountError(getRequestErrorMessage(err));
            })
            .finally(() => {
                if (ignore) return;

                setAccountLoading(false);
            });

        return () => {
            ignore = true;
        };
    }, [token]);

    const handleRegisterSuccess = (result: UserWithTokenAndAccount) => {
        clearDemoSetup();
        persistToken(result.token);
        setAccount(result.account);
        setAccountError('');
        setHistoryRefreshKey((current) => current + 1);
        setSessionMessage('Account created and active. Deposit funds to start testing the wallet flow.');
    };

    const handleLoginSuccess = (nextToken: string) => {
        clearDemoSetup();
        persistToken(nextToken);
        setAccountError('');
        setHistoryRefreshKey((current) => current + 1);
        setSessionMessage('Login complete. Account data is loading.');
    };

    const handleDemoSetupSuccess = (result: DemoSetupResult) => {
        persistToken(result.senderToken);
        persistDemoSetup(result.details);
        setAccount(result.senderAccount);
        setAccountError('');
        setHistoryRefreshKey((current) => current + 1);
        setSessionMessage('');
    };

    const handleLogout = async() => {
        if (loggingOut) return;
        setLoggingOut(true);
        setLogoutError('');
        try {
            await logout();
            persistToken(null);
            clearDemoSetup();
            setAccount(null);
            setAccountError('');
            setHistoryRefreshKey((current) => current + 1);
            setSessionMessage('Session cleared.');
        } catch (err) {
            setLogoutError(getRequestErrorMessage(err));
        } finally {
            setLoggingOut(false);
        }
    };

    const handleWalletMutation = async() => {
        await refreshAccount();
        setHistoryRefreshKey((current) => current + 1);
    };

    const sessionStatusCopy = demoSetup
        ? 'Demo session active. Deposit funds, then transfer to the prepared recipient.'
        : 'Session active. Deposit funds, then transfer to a recipient account.';

    if (restoringSession) {
        return <main className="app-shell"><Alert>Restoring session...</Alert></main>;
    }

    return (
        <main className="app-shell">
            <header className="app-hero">
                <div className="app-hero__copy">
                    <p className="eyebrow">Digital Wallet API</p>
                    <h1>Wallet Demo</h1>
                    <p>
                        Minimal interface for trying the Digital Wallet API. The project focuses on backend
                        correctness, not frontend complexity.
                    </p>
                </div>
            </header>

            <nav className="app-tabs" aria-label="Frontend sections">
                <Button
                    aria-pressed={activeSection === 'wallet'}
                    onClick={() => setActiveSection('wallet')}
                    type="button"
                    variant={activeSection === 'wallet' ? 'primary' : 'ghost'}
                >
                    Wallet Demo
                </Button>
                <Button
                    aria-pressed={activeSection === 'history'}
                    onClick={() => setActiveSection('history')}
                    type="button"
                    variant={activeSection === 'history' ? 'primary' : 'ghost'}
                >
                    Transaction History
                </Button>
                <Button
                    aria-pressed={activeSection === 'lab'}
                    onClick={() => setActiveSection('lab')}
                    type="button"
                    variant={activeSection === 'lab' ? 'primary' : 'ghost'}
                >
                    Mini Technical Lab
                </Button>
            </nav>

            {activeSection === 'wallet' ? (
                <>
                    {!isAuthenticated ? (
                        <section className="section-block">
                            <QuickDemoSetup
                                details={null}
                                isAuthenticated={isAuthenticated}
                                onReset={clearDemoSetup}
                                onSetupSuccess={handleDemoSetupSuccess}
                            />
                        </section>
                    ) : null}

                    <Alert variant="success">{sessionMessage}</Alert>
                    <Alert variant="error">{logoutError}</Alert>

                    {!isAuthenticated ? (
                        <section className="section-block section-block--compact" aria-labelledby="auth-heading">
                            <details className="manual-auth">
                                <summary id="auth-heading">Use manual register/login instead</summary>
                                <div className="app-grid app-grid--two manual-auth__grid">
                                    <RegisterForm onRegisterSuccess={handleRegisterSuccess} />
                                    <LoginForm onLoginSuccess={handleLoginSuccess} />
                                </div>
                            </details>
                        </section>
                    ) : null}

                    {isAuthenticated ? (
                        <section className="section-block" aria-labelledby="wallet-heading">
                            <div className="wallet-status">
                                <div className="wallet-status__copy">
                                    <span className="session-dot session-dot--active" />
                                    <div>
                                        <h2 id="wallet-heading">Wallet Demo</h2>
                                        <p>{sessionStatusCopy}</p>
                                        {demoSetup ? <span>Recipient: demo recipient selected</span> : null}
                                    </div>
                                </div>
                                <Button isLoading={loggingOut} onClick={handleLogout} type="button" variant="ghost">
                                    Log out / reset
                                </Button>
                                {demoSetup ? (
                                    <details className="technical-details wallet-status__details">
                                        <summary>Technical details</summary>
                                        <dl className="details-list details-list--compact">
                                            <div>
                                                <dt>Demo sender</dt>
                                                <dd>{demoSetup.sender.name} - {demoSetup.sender.email}</dd>
                                            </div>
                                            <div>
                                                <dt>Demo recipient</dt>
                                                <dd>{demoSetup.recipient.name} - {demoSetup.recipient.email}</dd>
                                            </div>
                                            <div>
                                                <dt>Recipient account ID</dt>
                                                <dd>{demoSetup.recipientAccountId}</dd>
                                            </div>
                                        </dl>
                                    </details>
                                ) : null}
                            </div>

                            <div className="app-grid app-grid--wallet">
                                <AccountPanel
                                    account={account}
                                    error={accountError}
                                    loading={accountLoading}
                                    onRefresh={refreshAccount}
                                    token={token}
                                />
                                <DepositForm onDepositSuccess={handleWalletMutation} token={token} />
                                <TransferForm
                                    balance={account?.balance ?? null}
                                    demoRecipientAccountId={demoSetup?.recipientAccountId ?? null}
                                    key={demoSetup?.recipientAccountId ?? 'manual-transfer'}
                                    onTransferSuccess={handleWalletMutation}
                                    token={token}
                                />
                            </div>
                        </section>
                    ) : null}
                </>
            ) : activeSection === 'history' ? (
                <TransactionHistory refreshKey={historyRefreshKey} token={token} />
            ) : (
                <MiniTechnicalLab onAccountRefresh={refreshAccount} token={token} />
            )}
        </main>
    );
};
