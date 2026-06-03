import type { ReactNode } from 'react';

type AlertVariant = 'success' | 'error' | 'info';

interface AlertProps {
    children?: ReactNode;
    variant?: AlertVariant;
}

export const Alert = ({ children, variant = 'info' }: AlertProps) => {
    if (!children) return null;

    return (
        <div className={`alert alert--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
            {children}
        </div>
    );
};
