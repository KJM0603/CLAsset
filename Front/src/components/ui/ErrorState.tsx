import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import Card from '@/components/ui/Card';

export interface ErrorStateProps extends Omit<
  ComponentPropsWithRef<'section'>,
  'children' | 'title'
> {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
}

export default function ErrorState({
  title,
  description,
  action,
  headingLevel = 2,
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
      <Card
        variant="error"
        className="flex flex-col items-start gap-5 md:flex-row md:items-center"
      >
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-error text-caption font-bold text-white"
        >
          !
        </span>
        <div className="min-w-0 flex-1">
          <Heading id={titleId} className="text-subtitle text-text-1">
            {title}
          </Heading>
          {hasDescription && (
            <div id={descriptionId} className="mt-1.5 text-body text-text-2">
              {description}
            </div>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </Card>
    </section>
  );
}
