import { useState } from 'react';
import { deposit, transfer } from '../api/transactions';
import type { TransactionData } from '../api/interfaces';
import { requestErrorHandler } from '../utils/requestErrorHandler';

export const DepositSection = ({token}: {token: string | null}) => {
    const [amount, setAmount] = useState(0);
    const buttonDisabled: boolean = amount <= 0 || amount > 10000;
    const [error, setError] = useState("");
    const [result, setResult] = useState<unknown>("");
    const [loading, setLoading] = useState<boolean>(false);

    const handleDeposit = async() => {
        let res: TransactionData | null = null;
        setLoading(true);
        setError("");
        try {
            res = await deposit(token, { amount });
        } catch (err){
            requestErrorHandler(err, setError);
        } finally {
            setResult(JSON.stringify(res, null, 2))
            setLoading(false);
        }
    }

    return (
        <>
            <h2>Deposit Section</h2>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    handleDeposit();
                }}
            >
                <label>Amount to deposit</label>
                <input
                    type="number"
                    value={amount}
                    onChange={(event) => setAmount(Number(event.target.value))}
                />

                <button
                    type="submit"
                    disabled={buttonDisabled}
                >
                    Send
                </button>
            </form>

            <p>Res: {JSON.stringify(result, null, 2)}</p>
            <p>Loading: {loading}</p>
            <p>Error: {error}</p>
        
        </>
    )
}

export const TransferenceSection = ({token}: {token: string | null}) => {
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<unknown>();

    const [amount, setAmount] = useState(0);
    const [toUser, setToUser] = useState("");

    const handleTransference = async() => {
        setLoading(true);
        setError("");

        let res: TransactionData | null = null;

        try {
            res = await transfer(token, toUser, { amount });
        } catch (err) {
            requestErrorHandler(err, setError);
        } finally {
            setResult(JSON.stringify(res, null, 2));
            setLoading(false);
        }
    }

    const buttonDisabled =
        amount <= 0 ||
        amount > 10000 ||
        toUser.trim() === "";

    return (
        <>
            <h2>Transference Section</h2>
            
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    handleTransference();
                }}
            >
                <label>Amount to transfer</label>
                <input
                    value={amount}
                    onChange={(event) => setAmount(Number(event.target.value))}
                />

                <label>Transfer to</label>
                <input
                    value={toUser}
                    onChange={(event) => setToUser(event.target.value)}
                />

                <button
                disabled={buttonDisabled}>Transfer</button>
                
            </form>

            <p>Res: {JSON.stringify(result, null, 2)}</p>
            <p>Loading: {loading}</p>
            <p>Error: {error}</p>
        </>
    )
}
