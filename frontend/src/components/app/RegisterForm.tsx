import { useState, type FormEvent } from 'react';
import { register } from '../../api/auth';
import type { UserWithTokenAndAccount } from '../../api/interfaces';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';

interface RegisterFormProps {
    onRegisterSuccess: (result: UserWithTokenAndAccount) => void;
}

export const RegisterForm = ({ onRegisterSuccess }: RegisterFormProps) => {
    const [email, setEmail] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [success, setSuccess] = useState('');

    const canSubmit = (
        name.trim() !== '' &&
        email.trim() !== '' &&
        password.trim() !== '' &&
        !loading
    );

    const handleSubmit = async(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');
        setSuccess('');
        setLoading(true);

        try {
            const result = await register({
                email: email.trim(),
                name: name.trim(),
                password,
            });

            setSuccess(`Registered ${result.name}. Account is ready.`);
            setPassword('');
            onRegisterSuccess(result);
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Card eyebrow="New user" title="Register">
            <form className="form" onSubmit={handleSubmit}>
                <Input
                    autoComplete="name"
                    id="register-name"
                    label="Name"
                    maxLength={15}
                    minLength={3}
                    onChange={(event) => setName(event.target.value)}
                    required
                    type="text"
                    value={name}
                />
                <Input
                    autoComplete="email"
                    id="register-email"
                    label="Email"
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    type="email"
                    value={email}
                />
                <Input
                    autoComplete="new-password"
                    id="register-password"
                    label="Password"
                    minLength={2}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                />

                <Button disabled={!canSubmit} isLoading={loading} type="submit">
                    Create account
                </Button>
            </form>

            <Alert variant="success">{success}</Alert>
            <Alert variant="error">{error}</Alert>
        </Card>
    );
};
