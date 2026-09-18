import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import InlineFieldError from '@/components/ui/InlineFieldError';

export interface InputProps extends ComponentPropsWithRef<'input'> {
  label: ReactNode;
  /** 옆 제목이 이미 무엇을 넣는 칸인지 말해 줄 때. 라벨은 읽히기만 하고 보이지 않는다. */
  labelHidden?: boolean;
  description?: ReactNode;
  errorMessage?: ReactNode;
  suffix?: ReactNode;
  containerClassName?: string;
}

export default function Input({
  label,
  labelHidden = false,
  description,
  errorMessage,
  suffix,
  containerClassName,
  id,
  required = false,
  disabled = false,
  className,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? `input-${generatedId}`;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const hasDescription = description !== undefined && description !== null;
  const hasErrorMessage = errorMessage !== undefined && errorMessage !== null;
  const isInvalid =
    hasErrorMessage ||
    (ariaInvalid !== undefined &&
      ariaInvalid !== false &&
      ariaInvalid !== 'false');
  const describedBy = [
    ariaDescribedBy,
    hasErrorMessage ? errorId : hasDescription ? descriptionId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={containerClassName}>
      <label
        htmlFor={inputId}
        className={
          labelHidden
            ? 'sr-only'
            : [
                'mb-2 block text-caption font-semibold',
                disabled ? 'text-text-4' : 'text-text-1',
              ].join(' ')
        }
      >
        {label}
        {required && (
          <span aria-hidden="true" className="text-error">
            {' '}
            *
          </span>
        )}
      </label>
      <div className="relative">
        <input
          {...props}
          id={inputId}
          required={required}
          disabled={disabled}
          aria-describedby={describedBy || undefined}
          aria-invalid={hasErrorMessage ? true : ariaInvalid}
          className={[
            'h-control w-full rounded-control border bg-card px-4 text-body text-text-1 transition-colors placeholder:text-text-disabled disabled:cursor-not-allowed disabled:border-surface-3 disabled:bg-surface-1 disabled:text-text-disabled disabled:placeholder:text-text-disabled',
            suffix ? 'pr-16 text-right font-semibold' : '',
            isInvalid
              ? 'border-error hover:border-error focus-visible:border-error'
              : 'border-border hover:border-text-disabled focus-visible:border-primary',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-caption text-text-3">
            {suffix}
          </span>
        )}
      </div>
      {hasErrorMessage ? (
        <InlineFieldError id={errorId}>{errorMessage}</InlineFieldError>
      ) : hasDescription ? (
        <p id={descriptionId} className="mt-1.5 text-caption text-text-3">
          {description}
        </p>
      ) : null}
    </div>
  );
}
