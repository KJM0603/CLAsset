import type { ComponentPropsWithRef } from 'react';

export type BadgeVariant = 'progress' | 'complete' | 'locked' | 'error';

export interface BadgeProps extends ComponentPropsWithRef<'span'> {
  variant?: BadgeVariant;
}

const variantClassNames: Record<BadgeVariant, string> = {
  progress: 'bg-tint text-primary-hover',
  complete: 'bg-warning-bg text-warning-text',
  locked: 'bg-surface-2 text-text-3',
  error: 'bg-error-bg text-error-text',
};

export default function Badge({
  variant = 'progress',
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      {...props}
      className={[
        'inline-flex items-center rounded-md px-2.5 py-1 text-caption font-semibold',
        variantClassNames[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
