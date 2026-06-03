import type { InputHTMLAttributes } from 'react';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
    error?: string;
    hint?: string;
    id: string;
    label: string;
}

export const Input = ({
    error,
    hint,
    id,
    label,
    className = '',
    ...props
}: InputProps) => (
    <div className={`field ${className}`.trim()}>
        <label className="field__label" htmlFor={id}>{label}</label>
        <input
            aria-describedby={hint ? `${id}-hint` : undefined}
            aria-invalid={Boolean(error)}
            className="field__input"
            id={id}
            {...props}
        />
        {hint ? <p className="field__hint" id={`${id}-hint`}>{hint}</p> : null}
        {error ? <p className="field__error">{error}</p> : null}
    </div>
);
