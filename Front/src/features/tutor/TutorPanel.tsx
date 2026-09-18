import { Fragment, useId, useState, type KeyboardEvent } from 'react';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import {
  ConceptCard,
  MisconceptionCard,
} from '@/features/interpretation/ConceptCard';
import IssueSummary from '@/features/interpretation/IssueSummary';
import {
  findIssue,
  isDefined,
  issueDetailLink,
} from '@/features/interpretation/model';
import { renderWithFacts } from '@/features/interpretation/renderWithFacts';
import type {
  Concept,
  InterpretationScope,
  Misconception,
} from '@/features/interpretation/types';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import {
  TUTOR_MESSAGE_MAX_LENGTH,
  type TutorSource,
  type TutorTurnResponse,
} from './types';
import { useTutorTurns } from './useTutorTurns';

const sourceBadges: Record<
  TutorSource,
  { label: string; variant: BadgeVariant }
> = {
  LLM: { label: 'AI 답변', variant: 'progress' },
  TEMPLATE_FALLBACK: { label: '준비된 설명', variant: 'locked' },
  TEMPLATE_REDIRECT: { label: '학습 안내', variant: 'complete' },
};

interface TutorPanelProps {
  portfolioId: number;
  scope: InterpretationScope;
  concepts: Concept[];
  misconceptions: Misconception[];
  issues: ResultIssuesResponse | null;
  issueDetailState: unknown;
}

type TutorReplyProps = TutorPanelProps & { response: TutorTurnResponse };

/** 튜터 답 하나. 모든 문장은 텍스트로만 그리고, 숫자·개념·사건은 ID로 받아 이미 가진 자료로 그린다. */
function TutorReply({
  response,
  portfolioId,
  scope,
  concepts,
  misconceptions,
  issues,
  issueDetailState,
}: TutorReplyProps) {
  const { explanation } = response;
  const badge = sourceBadges[response.source] ?? sourceBadges.LLM;
  const facts = (response.factIds ?? [])
    .map((id) => scope.facts.find((fact) => fact.id === id))
    .filter(isDefined);
  const conceptCards = (explanation.conceptIds ?? [])
    .map((id) => concepts.find((concept) => concept.id === id))
    .filter(isDefined);
  const misconceptionCards = (explanation.misconceptionIds ?? [])
    .map((id) => misconceptions.find((item) => item.id === id))
    .filter(isDefined);
  const matchedIssues = (response.issueIds ?? [])
    .map((id) => findIssue(issues, id))
    .filter(isDefined);

  return (
    <div className="rounded-panel border border-border bg-card p-4">
      <Badge variant={badge.variant}>{badge.label}</Badge>
      {response.notice && (
        <p className="mt-3 rounded-control bg-warning-bg p-3 text-caption text-warning-text">
          {response.notice}
        </p>
      )}
      {explanation.feedback && (
        <p className="mt-3 text-body text-text-1">
          {renderWithFacts(explanation.feedback, scope.facts)}
        </p>
      )}
      {explanation.body && (
        <p className="mt-2 text-body text-text-2">
          {renderWithFacts(explanation.body, scope.facts)}
        </p>
      )}
      {facts.length > 0 && (
        <div className="mt-3">
          <p className="text-caption font-semibold text-text-2">
            함께 본 계산 사실
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-caption text-text-3 marker:text-text-4">
            {facts.map((fact) => (
              <li key={fact.id}>{renderWithFacts(fact.text, scope.facts)}</li>
            ))}
          </ul>
        </div>
      )}
      {conceptCards.length > 0 && (
        <div className="mt-3 space-y-2">
          {conceptCards.map((concept) => (
            <ConceptCard key={concept.id} concept={concept} compact />
          ))}
        </div>
      )}
      {misconceptionCards.length > 0 && (
        <div className="mt-3 space-y-2">
          {misconceptionCards.map((misconception) => (
            <MisconceptionCard
              key={misconception.id}
              misconception={misconception}
            />
          ))}
        </div>
      )}
      {matchedIssues.length > 0 && (
        <div className="mt-3 space-y-2">
          {matchedIssues.map((issue) => (
            <IssueSummary
              key={issue.issueId}
              issue={issue}
              detailTo={issueDetailLink(
                portfolioId,
                issue.issueId,
                issues?.issueDataVersion ?? null,
              )}
              detailState={issueDetailState}
            />
          ))}
        </div>
      )}
      {explanation.limit && (
        <p className="mt-3 text-caption text-text-4">
          한계 · {renderWithFacts(explanation.limit, scope.facts)}
        </p>
      )}
      {response.next && (
        <p className="mt-3 text-body font-semibold text-text-1">
          {renderWithFacts(response.next.text, scope.facts)}
        </p>
      )}
    </div>
  );
}

/**
 * 결과 해석 안의 AI 튜터. 턴 0은 해석 묶음의 핵심 수치와 성찰 질문으로 바로 그리고,
 * 그 뒤로는 답할 때마다 한 번씩 서버에 묻는다. 튜터 오류는 이 패널 안에서만 알린다.
 */
export default function TutorPanel(props: TutorPanelProps) {
  const { portfolioId, scope } = props;
  const headingId = useId();
  const inputId = useId();
  const counterId = useId();
  const noticeId = useId();
  const { exchanges, current, pending, error, send } = useTutorTurns(
    portfolioId,
    scope,
  );
  const [draft, setDraft] = useState('');
  const keyFact = scope.facts.find((fact) => fact.id === scope.keyFactId);
  // 튜터가 꺼져 있으면 다시 보내도 같은 답이 오므로 입력을 막는다.
  const locked = error?.kind === 'disabled';
  const canSend = !pending && !locked && draft.trim() !== '';

  async function submitDraft() {
    const message = draft.trim();
    if (!canSend) return;
    setDraft('');
    const sent = await send({ label: message });
    // 보내지 못했으면 다시 보낼 수 있게 쓴 글을 돌려놓는다.
    if (!sent) setDraft((value) => (value === '' ? message : value));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void submitDraft();
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-panel border border-tint-border bg-tint-weak p-5"
    >
      <h3 id={headingId} className="text-subtitle text-text-1">
        AI 튜터
      </h3>
      <p className="mt-1 text-caption text-text-3">
        질문에 답하면 튜터가 계산으로 확인한 사실과 가능한 설명을 나눠서 함께
        짚어 줘요.
      </p>
      <ol className="mt-4 space-y-3" aria-live="polite">
        <li className="rounded-panel border border-border bg-card p-4">
          {keyFact && (
            <p className="text-body text-text-2">
              {renderWithFacts(keyFact.text, scope.facts)}
            </p>
          )}
          <p className="mt-2 text-body font-semibold text-text-1">
            {scope.question.text}
          </p>
        </li>
        {exchanges.map((exchange) => (
          <Fragment key={exchange.key}>
            <li className="flex justify-end">
              <p className="max-w-[85%] rounded-panel bg-primary px-4 py-3 text-body break-words whitespace-pre-wrap text-white">
                {exchange.answer}
              </p>
            </li>
            <li>
              {exchange.response ? (
                <TutorReply {...props} response={exchange.response} />
              ) : (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-panel border border-border bg-card p-4 text-body text-text-2"
                >
                  <Spinner decorative size="sm" />
                  튜터가 답을 준비하고 있어요.
                </div>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
      {!pending && !locked && current.chips.length > 0 && (
        <div
          role="group"
          aria-label="답 고르기"
          className="mt-3 flex flex-wrap gap-2"
        >
          {current.chips.map((chip) => (
            <Button
              key={`${chip.choiceId ?? ''}:${chip.label}`}
              size="sm"
              variant="secondary"
              onClick={() => void send(chip)}
            >
              {chip.label}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-control bg-error-bg p-3 text-caption text-error-text"
        >
          {error.message}
        </p>
      )}
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submitDraft();
        }}
      >
        <label
          htmlFor={inputId}
          className="text-caption font-semibold text-text-1"
        >
          직접 답하거나 물어보기
        </label>
        <textarea
          id={inputId}
          value={draft}
          maxLength={TUTOR_MESSAGE_MAX_LENGTH}
          rows={2}
          disabled={locked}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby={`${counterId} ${noticeId}`}
          placeholder="생각한 것을 적거나 궁금한 점을 물어보세요."
          className="mt-2 w-full resize-y rounded-control border border-border bg-card px-4 py-3 text-body text-text-1 placeholder:text-text-disabled hover:border-text-disabled focus-visible:border-primary disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-text-disabled"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p id={counterId} className="text-caption text-text-4">
            {draft.length} / {TUTOR_MESSAGE_MAX_LENGTH}
          </p>
          <Button type="submit" size="sm" disabled={!canSend}>
            보내기
          </Button>
        </div>
        <p id={noticeId} className="mt-2 text-caption text-text-4">
          입력한 내용은 답변을 만들기 위해 외부 AI(SSAFY GMS)로 전송돼요.
          개인정보는 적지 마세요. AI 답변은 틀릴 수 있고 투자 조언이 아니에요.
        </p>
      </form>
    </section>
  );
}
