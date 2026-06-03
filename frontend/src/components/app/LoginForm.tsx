import { useState, type FormEvent } from 'react';
import { login } from '../../api/auth';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

interface LoginFormProps {
    onLoginSuccess: (token: string) => Promise<void> | void;
}

export const LoginForm = ({ onLoginSuccess }: LoginFormProps) => {
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [nameOrEmail, setNameOrEmail] = useState('');
    const [password, setPassword] = useState('');
    const [success, setSuccess] = useState('');

    const canSubmit = nameOrEmail.trim() !== '' && password.trim() !== '' && !loading;

    const handleSubmit = async(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');
        setSuccess('');
        setLoading(true);

        try {
            const token = await login({
                nameOrEmail: nameOrEmail.trim(),
                password,
            });

            setSuccess('Login successful. Session token stored.');
            setPassword('');
            await onLoginSuccess(token);
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Card eyebrow="Existing user" title="Log in">
            <form className="form" onSubmit={handleSubmit}>
                <Input
                    autoComplete="username"
                    id="login-name-or-email"
                    label="Name or email"
                    onChange={(event) => setNameOrEmail(event.target.value)}
                    required
                    type="text"
                    value={nameOrEmail}
                />
                <Input
                    autoComplete="current-password"
                    id="login-password"
                    label="Password"
                    minLength={2}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                />

                <Button disabled={!canSubmit} isLoading={loading} type="submit">
                    Log in
                </Button>
            </form>

            <Alert variant="success">{success}</Alert>
            <Alert variant="error">{error}</Alert>
        </Card>
    );
};
