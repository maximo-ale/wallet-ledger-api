import { useState } from "react";
import { deposit } from "../api/transactions";

export const TestSection = () => {
    return (
        <>
            <h2>Test Section</h2>
        </>
    )
}

export const MultipleDeposits = ({token}: {token: string | null}) => {
    const [depositNumber, setDepositNumber] = useState(0);
    const [buttonDisabled, setButtonDisabled] = useState(false);

    const handleMultipleDeposits = async() => {
        setButtonDisabled(true);
        const reqs = [];
        
        for (let i = 0; i < depositNumber; i++){
            reqs[i] = deposit(token, { amount: 10 });
        }
        
        await Promise.all(reqs);

        setButtonDisabled(false);
    }

    return (
        <>
            <h3>Multiple deposits</h3>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    handleMultipleDeposits();
                }}
            >
                <label>Deposit number</label>
                <input
                    type="number"
                    value={depositNumber}
                    onChange={(event) => {
                        const value = Number(event.target.value) > 0 && Number(event.target.value) <= 100 ?
                        Number(event.target.value) :
                        10;
                        setDepositNumber(value);
                    }}
                />

                <button
                    disabled={buttonDisabled}
                >Submit</button>
            </form>
        </>
    );
}

export const MultipleTransactions = ({token}: {token: string | null}) => {
    const [depositNumber, setDepositNumber] = useState(0);
    const [buttonDisabled, setButtonDisabled] = useState(false);

    const handleMultipleDeposits = async() => {
        setButtonDisabled(true);
        const reqs = [];
        
        for (let i = 0; i < depositNumber; i++){
            reqs[i] = deposit(token, { amount: 10 });
        }
        
        await Promise.all(reqs);

        setButtonDisabled(false);
    }

    return (
        <>
            <h3>Multiple deposits</h3>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    handleMultipleDeposits();
                }}
            >
                <label>Deposit number</label>
                <input
                    type="number"
                    value={depositNumber}
                    onChange={(event) => {
                        const value = Number(event.target.value) > 0 && Number(event.target.value) <= 100 ?
                        Number(event.target.value) :
                        10;
                        setDepositNumber(value);
                    }}
                />

                <button
                    disabled={buttonDisabled}
                >Submit</button>
            </form>
        </>
    );
}
