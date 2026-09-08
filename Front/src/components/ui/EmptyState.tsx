import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import Card from '@/components/ui/Card';

export interface EmptyStateProps extends Omit<
  ComponentPropsWithRef<'section'>,
  'children' | 'title'
> {
  title: ReactNode;
  description?: ReactNode;
  visual?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
}

export default function EmptyState({
  title,
  description,
  visual,
  action,
  headingLevel = 2,
  className,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  ...props
}: EmptyStateProps) {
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
      aria-labelledby={ariaLabelledBy ?? titleId}
      aria-describedby={describedBy || undefined}
      className={className}
    >
      <Card className="flex flex-col items-center gap-3 p-9 text-center">
        {visual && <div>{visual}</div>}
        <Heading id={titleId} className="text-subtitle text-text-1">
          {title}
        </Heading>
        {hasDescription && (
          <div id={descriptionId} className="max-w-sm text-body text-text-3">
            {description}
          </div>
        )}
        {action && <div className="mt-1">{action}</div>}
      </Card>
    </section>
  );
}
