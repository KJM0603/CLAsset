import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';

export interface ErrorStateProps extends Omit<
  ComponentPropsWithRef<'section'>,
  'children' | 'title'
> {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  /** 입력 폼 사이처럼 좁은 자리에 쓰는 한 줄 높이 알림. */
  compact?: boolean;
}

export default function ErrorState({
  title,
  description,
  action,
  headingLevel = 2,
  compact = false,
  role = 'alert',
  className,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  ...props
}: ErrorStateProps) {
  const generatedId = useId();
  const titleId = `${generatedId}-title`;
  const descriptionId = `${generatedId}-description`;
  const hasDescription = description !== undefined && description !== null;
  const describedBy = [
    ariaDescribedBy,
    hasDescription ? descriptionId : undefined,
  ]
    .filter(Boolean)
    .join(' ');
  const Heading = `h${headingLevel}` as const;

  return (
    <section
      {...props}
      role={role}
      aria-labelledby={ariaLabelledBy ?? titleId}
      aria-describedby={describedBy || undefined}
      className={className}
    >
      <div
        className={`rounded-card border-[1.5px] border-error bg-card ${
          compact
            ? 'flex items-center gap-2.5 p-3'
            : 'flex flex-col items-start gap-5 p-6 md:flex-row md:items-center'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex shrink-0 items-center justify-center rounded-full bg-error font-bold text-white ${compact ? 'size-5 text-xs' : 'size-9 text-caption'}`}
        >
          !
        </span>
        <div className="min-w-0 flex-1">
          <Heading
            id={titleId}
            className={`text-text-1 ${compact ? 'text-caption font-bold' : 'text-subtitle'}`}
          >
            {title}
          </Heading>
          {hasDescription && (
            <div
              id={descriptionId}
              className={`text-text-2 ${compact ? 'text-caption' : 'mt-1.5 text-body'}`}
            >
              {description}
            </div>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </section>
  );
}
