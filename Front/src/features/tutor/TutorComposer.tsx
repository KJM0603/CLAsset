import { useId, useState, type KeyboardEvent } from 'react';
import Button from '@/components/ui/Button';
import { TUTOR_MESSAGE_MAX_LENGTH } from './types';
import type { TutorChip } from './useTutorTurns';

interface TutorComposerProps {
  /** 답을 기다리는 중이면 보내기를 막는다. */
  pending: boolean;
  /** 튜터가 꺼져 있으면 다시 보내도 같은 답이 오므로 입력을 막는다. */
  locked: boolean;
  send: (chip: TutorChip) => Promise<boolean>;
}

/** 채팅 창 맨 아래에 고정되는 입력 폼. 글자 수와 외부 AI 전송 고지를 늘 함께 보여준다. */
export default function TutorComposer({
  pending,
  locked,
  send,
}: TutorComposerProps) {
  const inputId = useId();
  const counterId = useId();
  const noticeId = useId();
  const [draft, setDraft] = useState('');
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
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submitDraft();
      }}
    >
      {/* 좁은 창이라 라벨은 화면에 그리지 않고 placeholder로 안내한다. */}
      <label htmlFor={inputId} className="sr-only">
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
        className="w-full resize-none rounded-control border border-border bg-card px-3 py-2 text-caption text-text-1 placeholder:text-text-disabled hover:border-text-disabled focus-visible:border-primary disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-text-disabled"
      />
      <div className="mt-1 flex items-center justify-between gap-3">
        <p id={counterId} className="text-xs text-text-4">
          {draft.length} / {TUTOR_MESSAGE_MAX_LENGTH}
        </p>
        <Button type="submit" size="sm" disabled={!canSend}>
          보내기
        </Button>
      </div>
      <p id={noticeId} className="mt-2 text-xs text-text-4">
        입력한 내용은 답변을 만들기 위해 외부 AI(SSAFY GMS)로 전송돼요.
        개인정보는 적지 마세요. AI 답변은 틀릴 수 있고 투자 조언이 아니에요.
      </p>
    </form>
  );
}
