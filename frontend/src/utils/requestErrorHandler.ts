import type { BackendError, ValidationError } from '../api/interfaces';
import { normalizeError } from './normalizeError';

const formatValidationError = (err: ValidationError): string => {
    const messages = [
        ...err.formErrors,
        ...Object.entries(err.errors).flatMap(([field, fieldMessages]) => (
            fieldMessages.map((message) => `${field}: ${message}`)
        )),
    ];

    return messages.length > 0 ? messages.join('\n') : err.message;
};

export const getRequestErrorMessage = (err: unknown): string => {
    const errorType: string = normalizeError(err);

    switch (errorType){
        case 'Validation': {
            const validationError = err as ValidationError;
            return formatValidationError(validationError);
        }
        case 'Backend': {
            const backendError = err as BackendError;
            return backendError.message;
        }
        default: {
            if (err instanceof Error) return err.message;

            return 'Unexpected error. Confirm the backend is running and try again.';
        }
    }  
}

export const requestErrorHandler = (err: unknown, setError: (value: string) => void) => {
    setError(getRequestErrorMessage(err));
}
