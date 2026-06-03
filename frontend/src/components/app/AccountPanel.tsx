import type { Account } from '../../api/interfaces';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface AccountPanelProps {
    account: Account | null;
    error: string;
    loading: boolean;
    onRefresh: () => Promise<unknown> | void;
    token: string | null;
}

const formatBalance = (balance: number) => (
    new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(balance)
);

export const AccountPanel = ({
    account,
    error,
    loading,
    onRefresh,
    token,
}: AccountPanelProps) => {
    const isAuthenticated = Boolean(token);

    return (
        <Card
            actions={isAuthenticated ? (
                <Button disabled={loading} onClick={() => void onRefresh()} type="button" variant="secondary">
                    {loading ? 'Refreshing...' : 'Refresh'}
                </Button>
            ) : null}
            className="wallet-action-card wallet-action-card--balance"
            title="Available balance"
        >
            {!isAuthenticated ? (
                <Alert>Register or log in to load an account.</Alert>
            ) : null}

            {loading && !account ? <p className="status-text">Loading account...</p> : null}
            {loading && account ? <p className="status-text">Refreshing balance...</p> : null}
            <Alert variant="error">{error}</Alert>

            {account ? (
                <div className="account-summary">
                    <strong className="balance-readout">{formatBalance(account.balance)}</strong>

                    <details className="technical-details">
                        <summary>Account technical details</summary>
                        <dl className="details-list details-list--compact">
                            <div>
                                <dt>Account ID</dt>
                                <dd>{account.accountId}</dd>
                            </div>
                            <div>
                                <dt>User ID</dt>
                                <dd>{account.userId}</dd>
                            </div>
                        </dl>
                    </details>
                </div>
            ) : null}

            {isAuthenticated && !loading && !account && !error ? (
                <Alert>Account details will appear here after the session is loaded.</Alert>
            ) : null}
        </Card>
    );
};
