import { useState, type FormEvent } from 'react';
import { deposit } from '../../api/transactions';
import type { TransactionData } from '../../api/interfaces';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

interface DepositFormProps {
    onDepositSuccess: (transaction: TransactionData) => Promise<void> | void;
    token: string | null;
}

const QUICK_AMOUNTS = [100, 500, 1000];

const formatCurrency = (amount: number) => (
    new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(amount)
);

const formatQuickAmount = (amount: number) => `$${amount}`;

export const DepositForm = ({ onDepositSuccess, token }: DepositFormProps) => {
    const [amount, setAmount] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState('');

    const parsedAmount = Number(amount);
    const canSubmit = (
        Boolean(token) &&
        amount.trim() !== '' &&
        Number.isFinite(parsedAmount) &&
        parsedAmount >= 1 &&
        !loading
    );

    const handleQuickAmount = (nextAmount: number) => {
        setAmount(String(nextAmount));
        setError('');
        setSuccess('');
    };

    const handleSubmit = async(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!token) {
            setError('Log in before sending a deposit.');
            return;
        }

        setError('');
        setSuccess('');
        setLoading(true);

        try {
            const transaction = await deposit(token, { amount: parsedAmount });
            await onDepositSuccess(transaction);

            setSuccess(`Deposited ${formatCurrency(transaction.amount)}. Balance refreshed.`);
            setAmount('');
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Card className="wallet-action-card" title="Deposit">
            <form className="form" onSubmit={handleSubmit}>
                <div className="quick-amounts" aria-label="Quick deposit amounts">
                    {QUICK_AMOUNTS.map((quickAmount) => (
                        <Button
                            disabled={loading || !token}
                            key={quickAmount}
                            onClick={() => handleQuickAmount(quickAmount + Number(amount))}
                            type="button"
                            variant="secondary"
                        >
                            {formatQuickAmount(quickAmount)}
                        </Button>
                    ))}
                </div>
                <Input
                    id="deposit-amount"
                    label="Amount"
                    min={1}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="100"
                    required
                    step="0.01"
                    type="number"
                    value={amount}
                />

                <Button disabled={!canSubmit} isLoading={loading} type="submit">
                    Deposit
                </Button>
            </form>

            <Alert variant="success">{success}</Alert>
            <Alert variant="error">{error}</Alert>
        </Card>
    );
};
