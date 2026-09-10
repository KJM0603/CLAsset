import type { ComponentPropsWithRef } from 'react';

export type SpinnerSize = 'sm' | 'md' | 'lg';
export type SpinnerTone = 'primary' | 'current';

export interface SpinnerProps extends Omit<
  ComponentPropsWithRef<'span'>,
  'children'
> {
  size?: SpinnerSize;
  tone?: SpinnerTone;
  label?: string;
  decorative?: boolean;
}

const sizeClassNames: Record<SpinnerSize, string> = {
  sm: 'size-3.5',
  md: 'size-5.5',
  lg: 'size-7',
};

const toneClassNames: Record<SpinnerTone, string> = {
  primary: 'text-primary',
  current: 'text-current',
};

export default function Spinner({
  size = 'md',
  tone = 'primary',
  label = '불러오는 중',
  decorative = false,
  className,
  ...props
}: SpinnerProps) {
  return (
    <span
      {...props}
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={[
        'inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none',
        sizeClassNames[size],
        toneClassNames[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
