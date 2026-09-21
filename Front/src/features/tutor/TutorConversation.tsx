import { Fragment, useEffect, useRef, type Ref } from 'react';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { scopeLabel } from '@/features/interpretation/model';
import { renderWithFacts } from '@/features/interpretation/renderWithFacts';
import TutorComposer from './TutorComposer';
import TutorReply, { type TutorReferences } from './TutorReply';
import {
  useTutorTurns,
  type TutorChip,
  type TutorExchange,
} from './useTutorTurns';

interface TutorConversationProps extends TutorReferences {
  /** 지금 채팅 창에 보이는 범위인지. 보이지 않아도 마운트해 두어 대화를 지킨다. */
  visible: boolean;
}

/** 방금 보낸 말 위에 남겨 둘 여백(px). 대화 목록의 위쪽 안쪽 여백(py-3)과 같다. */
const LATEST_ANSWER_OFFSET = 12;

/**
 * 대화 목록을 맨 아래로 내린다. 다만 새 답이 목록보다 길면 첫 줄이 가려지므로 방금 보낸 말보다
 * 더 내려가지는 않는다. jsdom처럼 scrollTo가 없는 환경에서는 scrollTop으로 옮긴다.
 */
function scrollToLatest(list: HTMLElement, latestAnswer: HTMLElement | null) {
  const end = list.scrollHeight - list.clientHeight;
  const top = Math.max(
    0,
    latestAnswer
      ? Math.min(end, latestAnswer.offsetTop - LATEST_ANSWER_OFFSET)
      : end,
  );
  if (typeof list.scrollTo === 'function') {
    list.scrollTo({ top });
    return;
  }
  list.scrollTop = top;
}

/** 대화 목록이 이미 `aria-live`라 여기에 `role="status"`를 또 두면 같은 변화를 두 번 읽는다. */
function PendingReply() {
  return (
    <div className="flex items-center gap-2 rounded-panel border border-border bg-card p-3 text-caption text-text-2">
      <Spinner decorative size="sm" />
      챗봇이 답을 준비하고 있어요.
    </div>
  );
}

interface ExchangeItemsProps extends TutorReferences {
  exchange: TutorExchange;
  /** 가장 최근에 보낸 말에만 붙인다. 자동 스크롤의 기준이다. */
  answerRef?: Ref<HTMLLIElement>;
}

function ExchangeItems({
  exchange,
  answerRef,
  ...references
}: ExchangeItemsProps) {
  return (
    <Fragment>
      <li ref={answerRef} className="flex justify-end">
        <p className="max-w-[85%] rounded-panel bg-primary px-3 py-2 text-caption break-words whitespace-pre-wrap text-white">
          {exchange.answer}
        </p>
      </li>
      <li>
        {exchange.response ? (
          <TutorReply {...references} response={exchange.response} />
        ) : (
          <PendingReply />
        )}
      </li>
    </Fragment>
  );
}

interface ChipGroupProps {
  chips: TutorChip[];
  onPick: (chip: TutorChip) => void;
}

function ChipGroup({ chips, onPick }: ChipGroupProps) {
  return (
    <div
      role="group"
      aria-label="답 고르기"
      className="mt-3 flex flex-wrap justify-end gap-2"
    >
      {chips.map((chip) => (
        <Button
          key={`${chip.choiceId ?? ''}:${chip.label}`}
          size="sm"
          variant="secondary"
          onClick={() => onPick(chip)}
        >
          {chip.label}
        </Button>
      ))}
    </div>
  );
}

/**
 * 한 범위의 튜터 대화. 턴 0은 해석 묶음의 핵심 수치와 성찰 질문으로 바로 그리고,
 * 그 뒤로는 답할 때마다 한 번씩 서버에 묻는다. 대화 목록만 창 안에서 스크롤하고 입력 폼은 아래에 고정한다.
 * 튜터 오류는 이 대화 안에서만 알린다.
 */
export default function TutorConversation({
  visible,
  ...references
}: TutorConversationProps) {
  const { portfolioId, scope } = references;
  const list = useRef<HTMLDivElement>(null);
  const latestAnswer = useRef<HTMLLIElement>(null);
  const { exchanges, current, pending, error, send } = useTutorTurns(
    portfolioId,
    scope,
  );
  const keyFact = scope.facts.find((fact) => fact.id === scope.keyFactId);
  // 튜터가 꺼져 있으면 다시 보내도 같은 답이 오므로 입력을 막는다.
  const locked = error?.kind === 'disabled';
  const showChips = !pending && !locked && current.chips.length > 0;
  const answered = exchanges.filter((item) => item.response !== null).length;

  // 새 답·보내는 중 표시가 생기거나 숨겼던 대화가 다시 보이면 최근 대화로 내린다.
  useEffect(() => {
    if (visible && list.current) {
      scrollToLatest(list.current, latestAnswer.current);
    }
  }, [visible, exchanges.length, answered]);

  return (
    <section
      aria-label={`${scopeLabel(scope.scopeId)} 대화`}
      hidden={!visible}
      className={visible ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
    >
      <div
        ref={list}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-tint-weak px-4 py-3"
      >
        <ol className="space-y-3" aria-live="polite">
          <li className="rounded-panel border border-border bg-card p-3">
            {keyFact && (
              <p className="text-caption text-text-2">
                {renderWithFacts(keyFact.text, scope.facts)}
              </p>
            )}
            <p className="mt-2 text-caption font-semibold text-text-1">
              {scope.question.text}
            </p>
          </li>
          {exchanges.map((exchange, index) => (
            <ExchangeItems
              key={exchange.key}
              {...references}
              exchange={exchange}
              answerRef={
                index === exchanges.length - 1 ? latestAnswer : undefined
              }
            />
          ))}
        </ol>
        {showChips && (
          <ChipGroup chips={current.chips} onPick={(chip) => void send(chip)} />
        )}
      </div>
      <div className="border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {error && (
          <p
            role="alert"
            className="mb-2 rounded-control bg-error-bg p-2 text-caption text-error-text"
          >
            {error.message}
          </p>
        )}
        <TutorComposer pending={pending} locked={locked} send={send} />
      </div>
    </section>
  );
}
