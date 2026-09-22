import { useId } from 'react';
import { OVERVIEW_SCOPE_ID } from './model';
import { renderWithFacts } from './renderWithFacts';
import type { InterpretationScope } from './types';

/** 첫 번째 층. 엔진이 계산해 저장한 값으로만 만든 문장을 모두 보여준다. */
export default function FactLayer({ scope }: { scope: InterpretationScope }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-subtitle text-text-1">
        계산으로 확인한 사실
      </h3>
      <p className="mt-1 text-caption text-text-3">
        저장된 계산값으로 만든 문장이에요.
      </p>
      {scope.facts.length === 0 ? (
        <p className="mt-3 rounded-control bg-surface-2 p-3 text-body text-text-3">
          이 범위에서 보여줄 계산 사실이 없어요.
        </p>
      ) : (
        <ul className="mt-3 grid list-disc gap-x-8 gap-y-2 pl-5 text-body text-text-2 marker:text-text-4 md:grid-cols-2">
          {scope.facts.map((fact) => (
            <li key={fact.id}>{renderWithFacts(fact.text, scope.facts)}</li>
          ))}
        </ul>
      )}
      {scope.scopeId === OVERVIEW_SCOPE_ID && (
        <p className="mt-3 text-caption text-text-4">
          반올림 때문에 합이 조금 다를 수 있어요.
        </p>
      )}
    </section>
  );
}
