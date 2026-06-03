import { useState } from 'react';
import { createDemoUsers, type DemoSetupDetails, type DemoSetupResult } from '../../api/demoSetup';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface QuickDemoSetupProps {
    details: DemoSetupDetails | null;
    isAuthenticated: boolean;
    onReset: () => void;
    onSetupSuccess: (result: DemoSetupResult) => Promise<void> | void;
}

export const QuickDemoSetup = ({
    details,
    isAuthenticated,
    onReset,
    onSetupSuccess,
}: QuickDemoSetupProps) => {
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState('');

    const handleCreateDemoUsers = async() => {
        setError('');
        setSuccess('');
        setLoading(true);

        try {
            const result = await createDemoUsers();
            await onSetupSuccess(result);
            setSuccess('Demo session ready.');
        } catch (err) {
            setError(getRequestErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    const handleReset = () => {
        setError('');
        setSuccess('');
        onReset();
    };

    const buttonLabel = details ? 'New demo session' : 'Create demo session';

    if (details) {
        return (
            <section className="demo-banner" aria-label="Demo session">
                <div className="demo-banner__status">
                    <span className="session-dot session-dot--active" />
                    <div>
                        <strong>Demo session active</strong>
                        <p>Deposit funds, then transfer to the prepared demo recipient.</p>
                    </div>
                </div>

                <div className="demo-banner__actions">
                    <Button
                        disabled={loading}
                        isLoading={loading}
                        onClick={handleCreateDemoUsers}
                        type="button"
                        variant="secondary"
                    >
                        {buttonLabel}
                    </Button>
                    <Button disabled={loading} onClick={handleReset} type="button" variant="ghost">
                        Clear demo recipient
                    </Button>
                </div>

                <details className="technical-details demo-banner__details">
                    <summary>Technical details</summary>
                    <dl className="details-list details-list--compact">
                        <div>
                            <dt>{isAuthenticated ? 'Active sender' : 'Demo sender'}</dt>
                            <dd>{details.sender.name} - {details.sender.email}</dd>
                        </div>
                        <div>
                            <dt>Demo recipient</dt>
                            <dd>{details.recipient.name} - {details.recipient.email}</dd>
                        </div>
                        <div>
                            <dt>Recipient account ID</dt>
                            <dd>{details.recipientAccountId}</dd>
                        </div>
                    </dl>
                </details>

                <Alert variant="success">{success}</Alert>
                <Alert variant="error">{error}</Alert>
            </section>
        );
    }

    return (
        <Card
            actions={(
                <Button
                    disabled={loading}
                    isLoading={loading}
                    onClick={handleCreateDemoUsers}
                    type="button"
                >
                    {buttonLabel}
                </Button>
            )}
            className="quick-demo-card"
            title="Create demo session"
        >
            <p className="card-copy">
                Create a temporary demo session to test deposits and transfers without manual setup.
            </p>

            <Alert variant="success">{success}</Alert>
            <Alert variant="error">{error}</Alert>
        </Card>
    );
};
