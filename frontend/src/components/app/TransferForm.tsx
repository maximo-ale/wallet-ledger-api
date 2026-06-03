import { useState, type FormEvent } from 'react';
import { transfer } from '../../api/transactions';
import type { TransactionData } from '../../api/interfaces';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

interface TransferFormProps {
    balance: number | null;
    demoRecipientAccountId?: string | null;
    onTransferSuccess: (transaction: TransactionData) => Promise<void> | void;
    token: string | null;
}

const QUICK_AMOUNTS = [50, 100, 250];

const formatCurrency = (amount: number) => (
    new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(amount)
);

const formatQuickAmount = (amount: number) => `$${amount}`;

export const TransferForm = ({
    balance,
    demoRecipientAccountId,
    onTransferSuccess,
    token,
}: TransferFormProps) => {
    const [accountId, setAccountId] = useState(() => demoRecipientAccountId ?? '');
    const [amount, setAmount] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState('');

    const parsedAmount = Number(amount);
    const targetAccountId = demoRecipientAccountId ?? accountId;
    const hasTransferableBalance = typeof balance === 'number' && balance > 0;
    const amountIsValid = (
        amount.trim() !== '' &&
        Number.isFinite(parsedAmount) &&
        parsedAmount >= 1 &&
        (typeof balance !== 'number' || parsedAmount <= balance)
    );
    const canSubmit = (
        Boolean(token) &&
        hasTransferableBalance &&
        targetAccountId.trim() !== '' &&
        amountIsValid &&
        !loading
    );

    const handleQuickAmount = (nextAmount: number) => {
        setAmount(String(nextAmount + Number(amount)));
        setError('');
        setSuccess('');
    };

    const handleSubmit = async(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!token) {
            setError('Log in before sending a transfer.');
            return;
        }

        setError('');
        setSuccess('');
        setLoading(true);

        try {
            const transaction = await transfer(token, targetAccountId.trim(), { amount: parsedAmount });
            await onTransferSuccess(transaction);
            setSuccess(`Transferred ${formatCurrency(transaction.amount)}. Balance refreshed.`);
            setAccountId('');
            setAmount('');
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    const transferHint = (() => {
        if (balance === null) return 'Loading balance before transfers are enabled.';
        if (balance <= 0) return 'Deposit funds before transferring.';
        if (amount.trim() === '' || amountIsValid) return '';
        if (parsedAmount > balance) return `Available balance is ${formatCurrency(balance)}.`;

        return 'Enter an amount of at least 1.';
    })();

    return (
        <Card className="wallet-action-card" title="Transfer">
            <form className="form" onSubmit={handleSubmit}>
                {demoRecipientAccountId ? (
                    <p className="recipient-line">Recipient: Demo recipient selected</p>
                ) : (
                    <Input
                        id="transfer-account-id"
                        label="Recipient account ID"
                        onChange={(event) => setAccountId(event.target.value)}
                        placeholder="UUID"
                        required
                        type="text"
                        value={accountId}
                    />
                )}
                <div className="quick-amounts" aria-label="Quick transfer amounts">
                    {QUICK_AMOUNTS.map((quickAmount) => (
                        <Button
                            disabled={loading || !token}
                            key={quickAmount}
                            onClick={() => handleQuickAmount(quickAmount)}
                            type="button"
                            variant="secondary"
                        >
                            {formatQuickAmount(quickAmount)}
                        </Button>
                    ))}
                </div>
                <Input
                    id="transfer-amount"
                    label="Amount"
                    min={1}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="50"
                    required
                    step="0.01"
                    type="number"
                    value={amount}
                />
                {transferHint ? <p className="form-hint">{transferHint}</p> : null}

                {demoRecipientAccountId ? (
                    <details className="technical-details">
                        <summary>Transfer technical details</summary>
                        <dl className="details-list details-list--compact">
                            <div>
                                <dt>Recipient account ID</dt>
                                <dd>{demoRecipientAccountId}</dd>
                            </div>
                        </dl>
                    </details>
                ) : null}

                <Button disabled={!canSubmit} isLoading={loading} type="submit">
                    Transfer
                </Button>
            </form>

            <Alert variant="success">{success}</Alert>
            <Alert variant="error">{error}</Alert>
        </Card>
    );
};
