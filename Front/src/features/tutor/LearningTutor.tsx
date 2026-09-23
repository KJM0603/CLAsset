import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import TutorComposer from './TutorComposer';
import TutorLauncher from './TutorLauncher';
import TutorPendingReply from './TutorPendingReply';
import TutorReply from './TutorReply';
import { useSheetModal } from './useSheetModal';
import {
  getLearningTutorCapabilities,
  postLearningTutorTurn,
  type LearningTutorTarget,
  type LearningTutorReply,
} from './learningApi';

interface Props {
  target: LearningTutorTarget;
  label: string;
}

/** Changing lesson/allocation/execution remounts the conversation and aborts its old request. */
export default function LearningTutor(props: Props) {
  return <LearningConversation key={JSON.stringify(props.target)} {...props} />;
}

function LearningConversation({ target, label }: Props) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  // Show the submitted question immediately, and retain it if the request fails.
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<
    { message: string; question: string; reply: LearningTutorReply }[]
  >([]);
  const active = useRef<AbortController | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const modal = useSheetModal(panel, open);

  useEffect(() => {
    const controller = new AbortController();
    getLearningTutorCapabilities(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setAvailable(result.tutorAvailable);
      })
      .catch(() => {
        /* Unavailable AI must never block the lesson. */
      });
    return () => {
      controller.abort();
      active.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (open) title.current?.focus();
    else if (returnFocus.current) {
      // useSheetModal has now removed inert from the launcher and the page.
      launcher.current?.focus();
      returnFocus.current = false;
    }
  }, [open]);
  useEffect(() => {
    if (open) end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open, turns, pending, error]);

  function close() {
    returnFocus.current = true;
    setOpen(false);
  }

  async function send({ label: message }: { label: string }) {
    if (active.current || locked) return false;
    const controller = new AbortController();
    active.current = controller;
    setSubmittedMessage(message);
    setPending(true);
    setError(null);
    try {
      const prior = turns.slice(-2).map((turn) => ({
        tutorQuestion: turn.question,
        userAnswer: turn.message,
      }));
      const reply = await postLearningTutorTurn(
        target,
        message,
        prior,
        controller.signal,
        turns.at(-1)?.reply.response.searchTopic ?? undefined,
      );
      if (controller.signal.aborted) return false;
      setTurns((old) => [
        ...old.slice(-19),
        {
          message,
          question:
            old.at(-1)?.reply.response.next?.text ??
            '지금 학습하는 내용에서 궁금한 점은 무엇인가요?',
          reply,
        },
      ]);
      setSubmittedMessage(null);
      return true;
    } catch (cause) {
      if (controller.signal.aborted) return false;
      const terminal =
        cause instanceof ApiError &&
        ['TUTOR_DISABLED', 'TUTOR_CONTEXT_EXPIRED'].includes(cause.code);
      setLocked(terminal);
      setError(
        cause instanceof ApiError
          ? cause.message
          : '답변을 받지 못했어요. 다시 시도해 주세요.',
      );
      return false;
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  if (!available) return null;
  return (
    <>
      <TutorLauncher
        ref={launcher}
        hintVisible={false}
        onOpen={() => setOpen(true)}
        onDismissHint={() => {}}
      />
      <div
        ref={panel}
        role="dialog"
        aria-labelledby={titleId}
        aria-modal={modal || undefined}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.stopPropagation();
            close();
          }
        }}
        className={
          open
            ? 'fixed inset-0 z-40 flex flex-col overflow-hidden bg-card sm:inset-auto sm:right-4 sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:h-[min(40rem,calc(100dvh-7rem))] sm:w-96 sm:rounded-card sm:border sm:border-border sm:shadow-lg lg:bottom-6'
            : 'hidden'
        }
      >
        <div className="flex items-center justify-between gap-2 bg-primary p-4 text-white">
          <div>
            <h2
              id={titleId}
              ref={title}
              tabIndex={-1}
              className="font-semibold"
            >
              학습 AI 챗봇
            </h2>
            <p className="text-xs">{label}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="AI 챗봇 닫기"
            className="min-h-touch px-2"
          >
            닫기
          </button>
        </div>
        <div
          className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
          aria-live="polite"
        >
          <p className="text-caption text-text-3">
            지금 학습하는 내용에서 궁금한 점을 물어보세요. 화면을 옮기면 새
            대화를 시작해요.
          </p>
          {target.mode === 'C3_PRE' && (
            <p className="text-caption text-text-3">
              선택 전에는 기준일 이전 자료와 기본 개념을 찾아 보여드려요.
            </p>
          )}
          {turns.map((turn) => (
            <div key={turn.reply.response.turnId} className="space-y-2">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-panel bg-primary px-3 py-2 text-caption break-words whitespace-pre-wrap text-white">
                  {turn.message}
                </p>
              </div>
              <TutorReply
                response={turn.reply.response}
                scope={turn.reply.scope}
                concepts={[]}
                misconceptions={[]}
                issues={null}
              />
            </div>
          ))}
          {submittedMessage !== null && (
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-panel bg-primary px-3 py-2 text-caption break-words whitespace-pre-wrap text-white">
                {submittedMessage}
              </p>
            </div>
          )}
          {pending && <TutorPendingReply />}
          {error && (
            <p role="alert" className="text-caption text-warning-text">
              {error}
            </p>
          )}
          <div ref={end} />
        </div>
        <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <TutorComposer pending={pending} locked={locked} send={send} />
        </div>
      </div>
    </>
  );
}
