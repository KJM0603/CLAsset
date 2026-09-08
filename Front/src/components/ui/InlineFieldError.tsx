import type { ComponentPropsWithRef } from 'react';

export type InlineFieldErrorProps = ComponentPropsWithRef<'p'>;

export default function InlineFieldError({
  role = 'alert',
  className,
  children,
  ...props
}: InlineFieldErrorProps) {
  return (
    <p
      {...props}
      role={role}
      className={[
        'mt-1.5 flex items-start gap-1.5 text-caption text-error-text',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-error text-[0.625rem] leading-none font-bold text-white"
      >
        !
      </span>
      <span>{children}</span>
    </p>
  );
}
