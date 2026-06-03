import { useState, type ReactNode } from 'react';
import {
    runConcurrentDepositsCheck,
    runDifferentBodyCheck,
    runDuplicateIdempotencyKeyCheck,
    type ConcurrentDepositsResult,
    type DifferentBodyResult,
    type DuplicateIdempotencyKeyResult,
    type LabResponseDetails,
} from '../../api/technicalLab';
import { getRequestErrorMessage } from '../../utils/requestErrorHandler';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

type LabCheckId = 'duplicate-key' | 'different-body' | 'concurrent-deposits';

type LabResult =
    | { check: 'duplicate-key'; data: DuplicateIdempotencyKeyResult }
    | { check: 'different-body'; data: DifferentBodyResult }
    | { check: 'concurrent-deposits'; data: ConcurrentDepositsResult };

interface MiniTechnicalLabProps {
    onAccountRefresh: () => Promise<unknown>;
    token: string | null;
}

interface LabCardProps {
    buttonLabel: string;
    children?: ReactNode;
    description: string;
    details?: LabResponseDetails[];
    disabled: boolean;
    error: string;
    isLoading: boolean;
    onRun: () => Promise<void>;
    title: string;
}

const formatCurrency = (amount: number) => (
    new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(amount)
);

const formatStatus = (status: number) => (status > 0 ? String(status) : 'No response');

const statusText = (value: boolean) => (value ? 'Yes' : 'No');

const ResultGrid = ({ children }: { children: ReactNode }) => (
    <dl className="lab-result-grid">
        {children}
    </dl>
);

const ResultItem = ({ label, value }: { label: string; value: ReactNode }) => (
    <div>
        <dt>{label}</dt>
        <dd>{value}</dd>
    </div>
);

const LabDetails = ({ responses }: { responses: LabResponseDetails[] }) => {
    if (responses.length === 0) return null;

    return (
        <details className="technical-details lab-details">
            <summary>Details</summary>
            <pre>{JSON.stringify(responses, null, 2)}</pre>
        </details>
    );
};

const LabCard = ({
    buttonLabel,
    children,
    description,
    details = [],
    disabled,
    error,
    isLoading,
    onRun,
    title,
}: LabCardProps) => (
    <Card className="lab-card" title={title}>
        <p className="card-copy">{description}</p>

        <div className="lab-card__action">
            <Button disabled={disabled} isLoading={isLoading} onClick={onRun} type="button" variant="secondary">
                {buttonLabel}
            </Button>
        </div>

        {children ? <div className="lab-card__result">{children}</div> : null}
        <Alert variant="error">{error}</Alert>
        <LabDetails responses={details} />
    </Card>
);

export const MiniTechnicalLab = ({ onAccountRefresh, token }: MiniTechnicalLabProps) => {
    const [errorByCheck, setErrorByCheck] = useState<Record<LabCheckId, string>>({
        'concurrent-deposits': '',
        'different-body': '',
        'duplicate-key': '',
    });
    const [loadingCheck, setLoadingCheck] = useState<LabCheckId | null>(null);
    const [resultByCheck, setResultByCheck] = useState<Partial<Record<LabCheckId, LabResult>>>({});

    const runCheck = async(check: LabCheckId) => {
        if (!token) return;

        setLoadingCheck(check);
        setErrorByCheck((current) => ({ ...current, [check]: '' }));

        try {
            const result: LabResult = await (async() => {
                if (check === 'duplicate-key') {
                    return {
                        check,
                        data: await runDuplicateIdempotencyKeyCheck(token),
                    };
                }

                if (check === 'different-body') {
                    return {
                        check,
                        data: await runDifferentBodyCheck(token),
                    };
                }

                return {
                    check,
                    data: await runConcurrentDepositsCheck(token),
                };
            })();

            setResultByCheck((current) => ({ ...current, [check]: result }));
        } catch (err) {
            setErrorByCheck((current) => ({ ...current, [check]: getRequestErrorMessage(err) }));
        } finally {
            await onAccountRefresh();
            setLoadingCheck(null);
        }
    };

    const duplicateResult = resultByCheck['duplicate-key'];
    const differentBodyResult = resultByCheck['different-body'];
    const concurrentResult = resultByCheck['concurrent-deposits'];
    const disabled = !token || loadingCheck !== null;

    return (
        <section className="section-block" aria-labelledby="technical-lab-heading">
            <div className="section-heading section-heading--simple">
                <div>
                    <h2 id="technical-lab-heading">Mini Technical Lab</h2>
                    <p>
                        Small checks that make backend behavior visible. These are not production wallet features.
                    </p>
                </div>
            </div>

            {!token ? (
                <Alert>Create a demo session in Wallet Demo before running lab checks.</Alert>
            ) : null}

            <div className="app-grid app-grid--lab">
                <LabCard
                    buttonLabel="Run check"
                    description="Send the same deposit request twice with the same Idempotency-Key."
                    details={duplicateResult?.check === 'duplicate-key' ? duplicateResult.data.responses : []}
                    disabled={disabled}
                    error={errorByCheck['duplicate-key']}
                    isLoading={loadingCheck === 'duplicate-key'}
                    onRun={() => runCheck('duplicate-key')}
                    title="Duplicate idempotency key"
                >
                    {duplicateResult?.check === 'duplicate-key' ? (
                        <ResultGrid>
                            <ResultItem label="Requests sent" value={duplicateResult.data.requestsSent} />
                            <ResultItem label="Final status" value={formatStatus(duplicateResult.data.finalStatus)} />
                            <ResultItem
                                label="Balance increased once"
                                value={statusText(duplicateResult.data.balanceIncreasedOnce)}
                            />
                        </ResultGrid>
                    ) : null}
                </LabCard>

                <LabCard
                    buttonLabel="Run check"
                    description="Reuse one Idempotency-Key for two deposit requests with different amounts."
                    details={differentBodyResult?.check === 'different-body' ? differentBodyResult.data.responses : []}
                    disabled={disabled}
                    error={errorByCheck['different-body']}
                    isLoading={loadingCheck === 'different-body'}
                    onRun={() => runCheck('different-body')}
                    title="Same key, different body"
                >
                    {differentBodyResult?.check === 'different-body' ? (
                        <ResultGrid>
                            <ResultItem label="First status" value={formatStatus(differentBodyResult.data.firstStatus)} />
                            <ResultItem label="Second status" value={formatStatus(differentBodyResult.data.secondStatus)} />
                            <ResultItem
                                label="Conflict detected"
                                value={statusText(differentBodyResult.data.conflictDetected)}
                            />
                        </ResultGrid>
                    ) : null}
                </LabCard>

                <LabCard
                    buttonLabel="Run check"
                    description="Send three small deposit requests at the same time."
                    details={concurrentResult?.check === 'concurrent-deposits' ? concurrentResult.data.responses : []}
                    disabled={disabled}
                    error={errorByCheck['concurrent-deposits']}
                    isLoading={loadingCheck === 'concurrent-deposits'}
                    onRun={() => runCheck('concurrent-deposits')}
                    title="Small concurrent deposits"
                >
                    {concurrentResult?.check === 'concurrent-deposits' ? (
                        <ResultGrid>
                            <ResultItem label="Requests sent" value={concurrentResult.data.requestsSent} />
                            <ResultItem label="Successful responses" value={concurrentResult.data.successfulResponses} />
                            <ResultItem
                                label="Expected increase"
                                value={formatCurrency(concurrentResult.data.expectedIncrease)}
                            />
                            <ResultItem
                                label="Actual increase"
                                value={formatCurrency(concurrentResult.data.actualIncrease)}
                            />
                            <ResultItem label="Pass/fail" value={concurrentResult.data.pass ? 'Pass' : 'Fail'} />
                        </ResultGrid>
                    ) : null}
                </LabCard>
            </div>
        </section>
    );
};
