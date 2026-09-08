import { useId, type ComponentPropsWithRef } from 'react';

export type ProgressVariant = 'primary' | 'subtle';

export interface ProgressProps extends Omit<
  ComponentPropsWithRef<'div'>,
  'children' | 'role' | 'aria-valuemin' | 'aria-valuemax' | 'aria-valuenow'
> {
  value: number;
  max?: number;
  label?: string;
  showLabel?: boolean;
  showValue?: boolean;
  variant?: ProgressVariant;
}

const fillClassNames: Record<ProgressVariant, string> = {
  primary: 'bg-primary',
  subtle: 'bg-progress-sub',
};

export default function Progress({
  value,
  max = 100,
  label = '진행률',
  showLabel = true,
  showValue = true,
  variant = 'primary',
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-valuetext': ariaValueText,
  ...props
}: ProgressProps) {
  const generatedLabelId = useId();
  const normalizedMax = Number.isFinite(max) && max > 0 ? max : 100;
  const finiteValue = Number.isFinite(value) ? value : 0;
  const normalizedValue = Math.min(Math.max(finiteValue, 0), normalizedMax);
  const percentage = Math.round((normalizedValue / normalizedMax) * 100);
  const labelId = showLabel ? generatedLabelId : undefined;
  const resolvedLabelledBy =
    ariaLabelledBy ?? (ariaLabel ? undefined : labelId);
  const resolvedLabel = ariaLabel ?? (resolvedLabelledBy ? undefined : label);

  return (
    <div {...props} className={className}>
      {(showLabel || showValue) && (
        <div
          className={[
            'mb-2 flex text-caption',
            showLabel ? 'justify-between' : 'justify-end',
          ].join(' ')}
        >
          {showLabel && (
            <span id={generatedLabelId} className="text-text-3">
              {label}
            </span>
          )}
          {showValue && (
            <span className="font-bold text-primary-hover">{percentage}%</span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={resolvedLabel}
        aria-labelledby={resolvedLabelledBy}
        aria-valuemin={0}
        aria-valuemax={normalizedMax}
        aria-valuenow={normalizedValue}
        aria-valuetext={ariaValueText ?? `${percentage}%`}
        className="h-2 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          aria-hidden="true"
          className={['h-full rounded-full', fillClassNames[variant]].join(' ')}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
