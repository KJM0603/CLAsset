import { useEffect, useId, useRef, useState } from 'react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { dottedDate } from '@/features/rehearsal/format';
import { intervalTypeNames } from '@/features/rehearsal/issueLabels';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import EventLayer from './EventLayer';
import ExplanationLayer from './ExplanationLayer';
import FactLayer from './FactLayer';
import ReflectionQuestion from './ReflectionQuestion';
import ScopeButtons from './ScopeButtons';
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
import type { ResultInterpretationState } from './useResultInterpretation';

/** 결과 화면이 이미 조회한 경제 이슈 상태. 사건 층이 그대로 쓴다. */
interface IssueContext {
  issues: ResultIssuesResponse | null;
  issuesLoading: boolean;
  issuesError: string | null;
  issueDetailState: unknown;
}

export interface InterpretationSectionProps extends IssueContext {
  portfolioId: number;
  /** 보고 있는 범위(`P`, `I1`~`I3`). null이면 접힌 상태다. */
  selectedScopeId: string | null;
  /** 범위를 고르면 그 ID를, '해석 접기'를 누르면 null을 넘긴다. */
  onSelectScope: (scopeId: string | null) => void;
  /** 결과 화면이 한 번 조회한 해석 상태. 떠 있는 AI 튜터와 같은 값을 쓴다. */
  interpretation: { state: ResultInterpretationState; retry: () => void };
  /** 보고 있는 범위로 튜터 채팅 창을 연다. */
  onOpenTutor: (scopeId: string) => void;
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

/** 튜터는 떠 있는 채팅 창에 있다. 여기서는 지금 보고 있는 범위로 그 창을 여는 길만 둔다. */
function TutorInvite({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-tint-border bg-tint-weak p-4">
      <p className="text-body text-text-2">
        이 범위의 결과를 AI 챗봇과 대화하면서 같이 읽어 볼 수 있어요.
      </p>
      <Button size="sm" aria-haspopup="dialog" onClick={onOpen}>
        AI 챗봇과 같이 읽어 보기
      </Button>
    </div>
  );
}

interface ScopeInterpretationProps extends IssueContext {
  portfolioId: number;
  scope: InterpretationScope;
  data: ResultInterpretationResponse;
  onOpenTutor: (scopeId: string) => void;
}

/** 한 범위의 해석. 범위를 바꾸면 새로 만들어 고른 답을 비운다. 튜터 대화는 채팅 창이 따로 지킨다. */
function ScopeInterpretation({
  portfolioId,
  scope,
  data,
  onOpenTutor,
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
        <TutorInvite onOpen={() => onOpenTutor(scope.scopeId)} />
      )}
    </div>
  );
}

function InterpretationBody({
  interpretation,
  selectedScopeId,
  onSelectScope,
  ...rest
}: InterpretationSectionProps) {
  const { state, retry } = interpretation;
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
      <ScopeButtons
        label="해석 범위"
        scopes={scopes}
        selectedScopeId={selectedScopeId}
        onSelect={onSelectScope}
        className="mt-5 flex flex-wrap gap-2"
      />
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
 * 결과 해석 섹션. 해석은 결과 화면이 한 번 조회해 넘겨 준다. 펼치면 핵심 수치 → 성찰 질문 →
 * 계산으로 확인한 사실 / 출처로 확인한 사건 / 가능한 설명과 한계 → AI 튜터 안내 순서로 보여주고,
 * '해석 접기'로 처음의 접힌 상태로 돌아간다.
 */
export default function InterpretationSection(
  props: InterpretationSectionProps,
) {
  const { selectedScopeId, onSelectScope } = props;
  const headingId = useId();
  const open = selectedScopeId !== null;
  const openButton = useRef<HTMLButtonElement>(null);
  const focusOpenButton = useRef(false);

  // 접은 뒤에는 다시 펼칠 수 있는 버튼으로 포커스를 옮긴다.
  useEffect(() => {
    if (open || !focusOpenButton.current) return;
    focusOpenButton.current = false;
    openButton.current?.focus();
  }, [open]);

  function collapse() {
    focusOpenButton.current = true;
    onSelectScope(null);
  }

  return (
    <Card
      id={INTERPRETATION_SECTION_ID}
      role="region"
      aria-labelledby={headingId}
      className="mt-6 scroll-mt-24"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* 구간 카드에서 해석을 열면 이 제목으로 포커스를 옮긴다(Tab 순서에는 넣지 않는다). */}
        <h2 id={headingId} tabIndex={-1} className="text-title text-text-1">
          결과 해석
        </h2>
        {open && (
          <Button size="sm" variant="secondary" onClick={collapse}>
            해석 접기
          </Button>
        )}
      </div>
      <p className="mt-2 text-body text-text-3">
        계산으로 확인한 사실, 날짜가 겹친 사건, 가능한 설명을 나눠서 읽어요.
      </p>
      {open ? (
        <>
          <InterpretationBody {...props} />
          {/* 내용이 길어 맨 아래에서도 접을 수 있게 한다. */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-caption text-text-4">{PAST_RESULT_NOTICE}</p>
            <Button size="sm" variant="text" onClick={collapse}>
              해석 접기
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            ref={openButton}
            onClick={() => onSelectScope(OVERVIEW_SCOPE_ID)}
          >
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
