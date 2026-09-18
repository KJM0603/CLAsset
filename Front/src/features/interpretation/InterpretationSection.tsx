import { useId, useState } from 'react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { dottedDate } from '@/features/rehearsal/format';
import { intervalTypeNames } from '@/features/rehearsal/issueLabels';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import TutorPanel from '@/features/tutor/TutorPanel';
import EventLayer from './EventLayer';
import ExplanationLayer from './ExplanationLayer';
import FactLayer from './FactLayer';
import ReflectionQuestion from './ReflectionQuestion';
import {
  INTERPRETATION_SECTION_ID,
  OVERVIEW_SCOPE_ID,
  PAST_RESULT_NOTICE,
  scopeLabel,
  scopesOf,
} from './model';
import {
  factValueTone,
  formatFactValue,
  renderWithFacts,
} from './renderWithFacts';
import type {
  InterpretationScope,
  ResultInterpretationResponse,
} from './types';
import {
  useResultInterpretation,
  type ResultInterpretationState,
} from './useResultInterpretation';

/** 결과 화면이 이미 조회한 경제 이슈 상태. 사건 층과 튜터가 그대로 쓴다. */
interface IssueContext {
  issues: ResultIssuesResponse | null;
  issuesLoading: boolean;
  issuesError: string | null;
  issueDetailState: unknown;
}

export interface InterpretationSectionProps extends IssueContext {
  portfolioId: number;
  /** 보고 있는 범위(`P`, `I1`~`I3`). null이면 아직 열지 않았고 해석도 조회하지 않는다. */
  selectedScopeId: string | null;
  onSelectScope: (scopeId: string) => void;
}

function ScopeSummary({ scope }: { scope: InterpretationScope }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-body font-semibold text-text-1">
        {scopeLabel(scope.scopeId)}
      </span>
      {scope.types.map((type) => (
        <Badge key={type} variant={type === 'UP20' ? 'complete' : 'progress'}>
          {intervalTypeNames[type] ?? type}
        </Badge>
      ))}
      <span className="text-caption text-text-3">
        {dottedDate(scope.startDate)} ~ {dottedDate(scope.endDate)}
      </span>
    </div>
  );
}

function KeyFact({ scope }: { scope: InterpretationScope }) {
  const fact = scope.facts.find((item) => item.id === scope.keyFactId);
  if (!fact) return null;
  return (
    <div
      role="group"
      aria-label="핵심 수치"
      className="rounded-panel bg-tint-weak p-5"
    >
      <p className="text-caption font-semibold text-primary-hover">핵심 수치</p>
      <strong className={`mt-1 block text-display ${factValueTone(fact)}`}>
        {formatFactValue(fact)}
      </strong>
      <p className="mt-1 text-body text-text-2">
        {renderWithFacts(fact.text, scope.facts)}
      </p>
    </div>
  );
}

interface ScopeInterpretationProps extends IssueContext {
  portfolioId: number;
  scope: InterpretationScope;
  data: ResultInterpretationResponse;
}

/** 한 범위의 해석. 범위를 바꾸면 새로 만들어 고른 답과 튜터 대화를 비운다. */
function ScopeInterpretation({
  portfolioId,
  scope,
  data,
  ...issueContext
}: ScopeInterpretationProps) {
  const [choiceId, setChoiceId] = useState<string | null>(null);
  const choice =
    scope.question.choices.find((item) => item.id === choiceId) ?? null;
  return (
    <div className="mt-6 space-y-8">
      <div className="space-y-4">
        <ScopeSummary scope={scope} />
        <KeyFact scope={scope} />
      </div>
      <ReflectionQuestion
        question={scope.question}
        selectedChoiceId={choiceId}
        onSelect={setChoiceId}
      />
      <FactLayer scope={scope} />
      <EventLayer
        {...issueContext}
        scope={scope}
        portfolioId={portfolioId}
        concepts={data.concepts}
        eventConceptLinks={data.eventConceptLinks}
        shownConceptIds={scope.explanations.map(
          (explanation) => explanation.conceptId,
        )}
      />
      <ExplanationLayer
        scope={scope}
        concepts={data.concepts}
        misconceptions={data.misconceptions}
        choice={choice}
      />
      {data.capabilities.tutorAvailable && (
        <TutorPanel
          portfolioId={portfolioId}
          scope={scope}
          concepts={data.concepts}
          misconceptions={data.misconceptions}
          issues={issueContext.issues}
          issueDetailState={issueContext.issueDetailState}
        />
      )}
    </div>
  );
}

interface InterpretationBodyProps extends InterpretationSectionProps {
  state: ResultInterpretationState;
  retry: () => void;
}

function InterpretationBody({
  state,
  retry,
  selectedScopeId,
  onSelectScope,
  ...rest
}: InterpretationBodyProps) {
  if (state.status === 'error') {
    return (
      <ErrorState
        className="mt-5"
        headingLevel={3}
        title="결과 해석을 불러오지 못했어요"
        description={state.error}
        action={<Button onClick={retry}>해석 다시 불러오기</Button>}
      />
    );
  }
  if (state.status !== 'success') {
    return (
      <div role="status" className="mt-5 flex items-center gap-3">
        <Spinner decorative />
        <p className="text-body text-text-2">결과 해석을 불러오고 있어요.</p>
      </div>
    );
  }
  const scopes = scopesOf(state.data);
  const scope = scopes.find((item) => item.scopeId === selectedScopeId);
  return (
    <>
      <div
        role="group"
        aria-label="해석 범위"
        className="mt-5 flex flex-wrap gap-2"
      >
        {scopes.map((item) => {
          const pressed = item.scopeId === selectedScopeId;
          return (
            <Button
              key={item.scopeId}
              size="sm"
              variant={pressed ? 'primary' : 'secondary'}
              aria-pressed={pressed}
              onClick={() => onSelectScope(item.scopeId)}
            >
              {scopeLabel(item.scopeId)}
            </Button>
          );
        })}
      </div>
      {scope ? (
        <ScopeInterpretation
          key={scope.scopeId}
          {...rest}
          scope={scope}
          data={state.data}
        />
      ) : (
        <p className="mt-6 rounded-control bg-surface-2 p-4 text-body text-text-3">
          이 범위의 해석을 찾지 못했어요. 위에서 다른 범위를 골라 주세요.
        </p>
      )}
    </>
  );
}

/**
 * 결과 해석 섹션. 사용자가 처음 열 때 해석을 한 번 조회하고, 핵심 수치 → 성찰 질문 →
 * 계산으로 확인한 사실 / 출처로 확인한 사건 / 가능한 설명과 한계 → AI 튜터 순서로 보여준다.
 */
export default function InterpretationSection(
  props: InterpretationSectionProps,
) {
  const { portfolioId, selectedScopeId, onSelectScope } = props;
  const headingId = useId();
  const open = selectedScopeId !== null;
  const { state, retry } = useResultInterpretation(portfolioId, open);

  return (
    <Card
      id={INTERPRETATION_SECTION_ID}
      role="region"
      aria-labelledby={headingId}
      className="mt-6 scroll-mt-24"
    >
      {/* 구간 카드에서 해석을 열면 이 제목으로 포커스를 옮긴다(Tab 순서에는 넣지 않는다). */}
      <h2 id={headingId} tabIndex={-1} className="text-title text-text-1">
        결과 해석
      </h2>
      <p className="mt-2 text-body text-text-3">
        계산으로 확인한 사실, 날짜가 겹친 사건, 가능한 설명을 나눠서 읽어요.
      </p>
      {open ? (
        <>
          <InterpretationBody {...props} state={state} retry={retry} />
          <p className="mt-8 border-t border-border pt-4 text-caption text-text-4">
            {PAST_RESULT_NOTICE}
          </p>
        </>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button onClick={() => onSelectScope(OVERVIEW_SCOPE_ID)}>
            전체 기간 해석 보기
          </Button>
          <p className="text-caption text-text-4">
            구간 카드의 ‘이 구간 해석 보기’로 구간별 해석도 열 수 있어요.
          </p>
        </div>
      )}
    </Card>
  );
}
