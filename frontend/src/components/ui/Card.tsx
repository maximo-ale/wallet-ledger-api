import type { ReactNode } from 'react';

interface CardProps {
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    eyebrow?: string;
    title?: string;
}

export const Card = ({
    actions,
    children,
    className = '',
    eyebrow,
    title,
}: CardProps) => (
    <section className={`card ${className}`.trim()}>
        {(eyebrow || title || actions) ? (
            <div className="card__header">
                <div>
                    {eyebrow ? <p className="card__eyebrow">{eyebrow}</p> : null}
                    {title ? <h2 className="card__title">{title}</h2> : null}
                </div>
                {actions ? <div className="card__actions">{actions}</div> : null}
            </div>
        ) : null}
        {children}
    </section>
);
