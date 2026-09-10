export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type ButtonState = 'default' | 'disabled' | 'loading';

interface ButtonClassNameOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  state?: ButtonState;
  className?: string;
}

const baseClassName =
  'inline-flex box-border shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-colors';

const sizeClassNames: Record<ButtonSize, string> = {
  sm: 'min-h-touch px-4 text-caption',
  md: 'min-h-control px-6 text-body',
  lg: 'min-h-13 px-7 text-base',
};

const defaultClassNames: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-white hover:bg-primary-hover active:bg-primary-hover disabled:bg-border disabled:text-text-disabled',
  secondary:
    'border border-border bg-card text-text-1 hover:bg-surface-1 active:border-border-strong active:bg-surface-3 disabled:border-surface-3 disabled:bg-card disabled:text-text-disabled',
  text: 'bg-transparent text-primary-hover hover:bg-tint active:bg-tint-border disabled:bg-transparent disabled:text-text-disabled',
  danger:
    'border border-error-border bg-card text-error-text hover:border-error hover:bg-error-bg active:border-error active:bg-error active:text-white disabled:border-surface-3 disabled:bg-card disabled:text-text-disabled',
};

const disabledClassNames: Record<ButtonVariant, string> = {
  primary: 'bg-border text-text-disabled',
  secondary: 'border border-surface-3 bg-card text-text-disabled',
  text: 'bg-transparent text-text-disabled',
  danger: 'border border-surface-3 bg-card text-text-disabled',
};

const loadingClassNames: Record<ButtonVariant, string> = {
  primary: 'cursor-wait bg-progress-sub text-white',
  secondary: 'cursor-wait border border-border bg-card text-text-4',
  text: 'cursor-wait bg-transparent text-text-4',
  danger: 'cursor-wait border border-error-border bg-card text-error-text',
};

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  state = 'default',
  className,
}: ButtonClassNameOptions = {}) {
  const stateClassName =
    state === 'loading'
      ? loadingClassNames[variant]
      : state === 'disabled'
        ? disabledClassNames[variant]
        : defaultClassNames[variant];

  return [baseClassName, sizeClassNames[size], stateClassName, className]
    .filter(Boolean)
    .join(' ');
}
