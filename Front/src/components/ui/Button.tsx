import type { ComponentPropsWithRef } from 'react';
import Spinner from '@/components/ui/Spinner';
import {
  buttonClassName,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui/buttonStyles';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
}

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel = '처리 중',
  disabled = false,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClassName({
        variant,
        size,
        state: loading ? 'loading' : disabled ? 'disabled' : 'default',
        className,
      })}
    >
      {loading ? (
        <>
          <Spinner decorative size="sm" tone="current" />
          <span>{loadingLabel}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
