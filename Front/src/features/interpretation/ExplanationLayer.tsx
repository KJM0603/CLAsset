import { useId } from 'react';
import { ConceptCard, MisconceptionCard } from './ConceptCard';
import { isDefined, orderExplanations, PAST_RESULT_NOTICE } from './model';
import { renderWithFacts } from './renderWithFacts';
import type {
  Concept,
  InterpretationChoice,
  InterpretationFact,
  InterpretationScope,
  Misconception,
} from './types';

interface ExplanationLayerProps {
  scope: InterpretationScope;
  concepts: Concept[];
  misconceptions: Misconception[];
  /** 성찰 질문에서 고른 선택지. 고르지 않았으면 null */
  choice: InterpretationChoice | null;
}

function ReasonFacts({
  reasons,
  facts,
}: {
  reasons: InterpretationFact[];
  facts: InterpretationFact[];
}) {
  return (
    <div className="mt-3 rounded-control bg-card p-3">
      <p className="text-caption font-semibold text-text-2">
        이 설명을 고른 이유
      </p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-caption text-text-3 marker:text-text-4">
        {reasons.map((fact) => (
          <li key={fact.id}>{renderWithFacts(fact.text, facts)}</li>
        ))}
      </ul>
    </div>
  );
}

/** 세 번째 층. 규칙이 고른 개념 카드와 그 한계, 흔한 오해, 이 해석 전체의 한계를 보여준다. */
export default function ExplanationLayer({
  scope,
  concepts,
  misconceptions,
  choice,
}: ExplanationLayerProps) {
  const headingId = useId();
  const factById = new Map(scope.facts.map((fact) => [fact.id, fact]));
  const conceptById = new Map(concepts.map((concept) => [concept.id, concept]));
  // "잘 모르겠어요"처럼 쉬운 설명을 원하면 그 선택지가 이어 주는 개념부터 쉬운 말로 보여준다.
  const easier = new Set(choice?.easier ? choice.followUpConceptIds : []);
  const cards = orderExplanations(scope.explanations, choice)
    .map((explanation) => ({
      explanation,
      concept: conceptById.get(explanation.conceptId),
    }))
    .filter(
      (card): card is typeof card & { concept: Concept } =>
        card.concept !== undefined,
    );
  const scopeMisconceptions = scope.misconceptionIds
    .map((id) => misconceptions.find((item) => item.id === id))
    .filter(isDefined);
  // 과거 결과 문장은 섹션 끝에 늘 있으므로 한계 목록에서 한 번 더 보여주지 않는다.
  const limits = scope.limits.filter((limit) => limit !== PAST_RESULT_NOTICE);

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-subtitle text-text-1">
        가능한 설명과 한계
      </h3>
      <p className="mt-1 text-caption text-text-3">
        검수한 개념으로 읽어 본 가능한 설명이에요. 이 결과만으로 원인을 확인할
        수는 없어요.
      </p>
      {cards.length === 0 ? (
        <p className="mt-3 rounded-control bg-surface-2 p-3 text-body text-text-3">
          이 범위에서 함께 읽을 개념이 없어요.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {cards.map(({ explanation, concept }) => {
            const reasons = explanation.reasonFactIds
              .map((id) => factById.get(id))
              .filter(isDefined);
            return (
              <ConceptCard
                key={concept.id}
                concept={concept}
                easierFirst={easier.has(concept.id)}
              >
                {reasons.length > 0 && (
                  <ReasonFacts reasons={reasons} facts={scope.facts} />
                )}
              </ConceptCard>
            );
          })}
        </div>
      )}
      {scopeMisconceptions.length > 0 && (
        <div className="mt-5">
          <h4 className="text-body font-semibold text-text-1">흔한 오해</h4>
          <div className="mt-2 space-y-3">
            {scopeMisconceptions.map((misconception) => (
              <MisconceptionCard
                key={misconception.id}
                misconception={misconception}
              />
            ))}
          </div>
        </div>
      )}
      {limits.length > 0 && (
        <div className="mt-5">
          <h4 className="text-body font-semibold text-text-1">
            이 해석의 한계
          </h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-body text-text-2 marker:text-text-4">
            {limits.map((limit, index) => (
              <li key={`${index}-${limit}`}>
                {renderWithFacts(limit, scope.facts)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
