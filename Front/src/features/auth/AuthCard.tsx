import type { ReactNode } from 'react';
import Card from '@/components/ui/Card';

interface AuthCardProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

export default function AuthCard({
  title,
  description,
  children,
  footer,
}: AuthCardProps) {
  return (
    <section className="mx-auto flex min-h-[calc(100svh-7.25rem)] w-full max-w-md items-center py-6 md:min-h-[calc(100svh-8.25rem)]">
      <div className="w-full">
        <header className="mb-6 text-center">
          <h1 className="text-display text-text-1">{title}</h1>
          <p className="mt-2 text-body text-text-3">{description}</p>
        </header>
        <Card className="p-5 md:p-7">
          {children}
          <div className="mt-6 border-t border-border pt-5 text-center text-body text-text-3">
            {footer}
          </div>
        </Card>
      </div>
    </section>
  );
}
