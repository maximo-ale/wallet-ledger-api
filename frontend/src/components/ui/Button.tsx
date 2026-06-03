import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    children: ReactNode;
    isLoading?: boolean;
    variant?: ButtonVariant;
}

export const Button = ({
    children,
    className = '',
    disabled,
    isLoading = false,
    variant = 'primary',
    ...props
}: ButtonProps) => (
    <button
        className={`button button--${variant} ${className}`.trim()}
        disabled={disabled || isLoading}
        {...props}
    >
        {isLoading ? 'Working...' : children}
    </button>
);
