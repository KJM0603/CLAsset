import type { ComponentPropsWithRef } from 'react';

export type CardVariant = 'default' | 'accent' | 'error';

export interface CardProps extends ComponentPropsWithRef<'div'> {
  variant?: CardVariant;
}

const variantClassNames: Record<CardVariant, string> = {
  default: 'border border-border',
  accent: 'border-[1.5px] border-primary',
  error: 'border-[1.5px] border-error',
};

export default function Card({
  variant = 'default',
  className,
  ...props
}: CardProps) {
  return (
    <div
      {...props}
      className={[
        'rounded-card bg-card p-6',
        variantClassNames[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
