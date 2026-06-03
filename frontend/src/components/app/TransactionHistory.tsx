import { useCallback, useEffect, useState } from 'react';
import { getMyIncomingTransactions, getMyOutgoingTransactions } from '../../api/transactions';
import type { TransactionData } from '../../api/interfaces';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

type HistoryMode = 'outgoing' | 'incoming';

interface TransactionHistoryProps {
    refreshKey: number;
    token: string | null;
}

const formatCurrency = (amount: number) => (
    new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(amount)
);

const formatDate = (value: string) => {
    if (!value) return 'No date';

    return new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(value));
};

const shortId = (value?: string | null) => {
    if (!value) return 'External';

    return value.length > 12 ? `${value.slice(0, 8)}...${value.slice(-4)}` : value;
};

const historyTitle = (transaction: TransactionData, mode: HistoryMode) => {
    if (transaction.type === 'deposit') return 'Deposit';

    return mode === 'outgoing' ? 'Transfer sent' : 'Transfer received';
};

export const TransactionHistory = ({ refreshKey, token }: TransactionHistoryProps) => {
    const [error, setError] = useState('');
    const [incoming, setIncoming] = useState<TransactionData[]>([]);
    const [loading, setLoading] = useState(false);
    const [mode, setMode] = useState<HistoryMode>('outgoing');
    const [outgoing, setOutgoing] = useState<TransactionData[]>([]);

    const loadHistory = useCallback(async() => {
        if (!token) {
            setIncoming([]);
            setOutgoing([]);
            setError('');
            return;
        }

        setLoading(true);
        setError('');

        try {
            const [nextOutgoing, nextIncoming] = await Promise.all([
                getMyOutgoingTransactions(token),
                getMyIncomingTransactions(token),
            ]);

            setOutgoing(nextOutgoing);
            setIncoming(nextIncoming);
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        void loadHistory();
    }, [loadHistory, refreshKey]);

    const transactions = mode === 'outgoing' ? outgoing : incoming;

    return (
        <section className="section-block">
            <Card
                actions={(
                    <Button disabled={loading || !token} onClick={loadHistory} type="button" variant="ghost">
                        Refresh
                    </Button>
                )}
                className="transaction-history-card"
                title="Transaction History"
            >
                <p className="card-copy">
                    Recent incoming and outgoing wallet activity from the backend API.
                </p>

                <div className="history-tabs" aria-label="Transaction history direction">
                    <Button
                        aria-pressed={mode === 'outgoing'}
                        onClick={() => setMode('outgoing')}
                        type="button"
                        variant={mode === 'outgoing' ? 'primary' : 'ghost'}
                    >
                        Outgoing
                    </Button>
                    <Button
                        aria-pressed={mode === 'incoming'}
                        onClick={() => setMode('incoming')}
                        type="button"
                        variant={mode === 'incoming' ? 'primary' : 'ghost'}
                    >
                        Incoming
                    </Button>
                </div>

                {!token ? <Alert>Create a demo session before loading transaction history.</Alert> : null}
                {loading ? <p className="status-text">Loading transaction history...</p> : null}
                <Alert variant="error">{error}</Alert>

                {!loading && token && !error && transactions.length === 0 ? (
                    <p className="status-text">No {mode} transactions yet.</p>
                ) : null}

                {!loading && !error && transactions.length > 0 ? (
                    <div className="history-list">
                        {transactions.map((transaction) => (
                            <article className="history-item" key={transaction.transactionId}>
                                <div className="history-item__main">
                                    <strong>{historyTitle(transaction, mode)}</strong>
                                    <span>{formatDate(transaction.transactionDate)}</span>
                                </div>
                                <dl className="history-item__details">
                                    <div>
                                        <dt>Amount</dt>
                                        <dd>{formatCurrency(transaction.amount)}</dd>
                                    </div>
                                    <div>
                                        <dt>From</dt>
                                        <dd>{shortId(transaction.fromAccountId)}</dd>
                                    </div>
                                    <div>
                                        <dt>To</dt>
                                        <dd>{shortId(transaction.toAccountId)}</dd>
                                    </div>
                                    <div>
                                        <dt>ID</dt>
                                        <dd>{shortId(transaction.transactionId)}</dd>
                                    </div>
                                </dl>
                            </article>
                        ))}
                    </div>
                ) : null}
            </Card>
        </section>
    );
};
