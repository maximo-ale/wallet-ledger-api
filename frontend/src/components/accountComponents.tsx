import { useState } from 'react';
import { myAccount } from '../api/accounts';
import type { Account } from '../api/interfaces'
import { requestErrorHandler } from '../utils/requestErrorHandler';

export const MyAccount = ({token}: {token: string | null}) => {
    const [result, setResult] = useState<Account | null>(null);
    const [err, setErr] = useState("");

    const handleGetAccount = async() => {
        try {
            setErr("");
            setResult(await myAccount(token));
        } catch (err) {
            requestErrorHandler(err, setErr);
        }
    }

    return (
        <>
            <h2>Account</h2>
            <button onClick={() => handleGetAccount()}>Get Account</button>

            <p>accountData: {JSON.stringify(result, null, 2)}</p>
            <p>err: {err}</p>
        </>
    )
}