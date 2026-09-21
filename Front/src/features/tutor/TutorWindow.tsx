import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import ScopeButtons from '@/features/interpretation/ScopeButtons';
import { scopesOf } from '@/features/interpretation/model';
import type { ResultInterpretationResponse } from '@/features/interpretation/types';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import TutorConversation from './TutorConversation';
import { useSheetModal } from './useSheetModal';

/**
 * 모바일은 화면 전체를 덮는 시트, `sm` 이상은 오른쪽 아래 고정 패널이다. 하단 내비(z-30)보다 높고
 * 모달(z-50)보다 낮은 층에 두고, 내비가 보이는 `lg` 미만에서는 내비 위로 띄운다.
 */
const WINDOW_CLASS_NAME =
  'fixed inset-0 z-40 flex flex-col overflow-hidden bg-card sm:inset-auto sm:right-4 sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:h-[min(40rem,calc(100dvh-7rem))] sm:w-96 sm:rounded-card sm:border sm:border-border sm:shadow-lg lg:right-6 lg:bottom-6';

interface WindowHeaderProps {
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}

function WindowHeader({ titleId, titleRef, onClose }: WindowHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3 bg-primary pt-[max(0.5rem,env(safe-area-inset-top))] pr-2 pb-2 pl-4 text-white sm:pt-2">
      <div className="min-w-0">
        {/* 창을 열면 이 제목으로 포커스를 옮긴다(Tab 순서에는 넣지 않는다). */}
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="text-body font-semibold"
        >
          AI 챗봇
        </h2>
        <p className="text-xs text-white/85">
          계산으로 확인한 사실과 가능한 설명을 나눠서 같이 읽어요.
        </p>
      </div>
      <button
        type="button"
        aria-label="AI 챗봇 닫기"
        onClick={onClose}
        className="flex size-touch shrink-0 items-center justify-center rounded-control hover:bg-primary-hover"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5">
          <path
            d="M5 5l10 10M15 5L5 15"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

interface TutorWindowProps {
  open: boolean;
  /** 보고 있는 범위. 해석 묶음에 없는 범위면 전체 기간을 보여준다. */
  scopeId: string;
  /** 값이 바뀌면 창 안으로 포커스를 옮긴다. */
  focusSeq: number;
  portfolioId: number;
  data: ResultInterpretationResponse;
  issues: ResultIssuesResponse | null;
  onSelectScope: (scopeId: string) => void;
  onClose: () => void;
}

/**
 * 떠 있는 튜터 채팅 창. 결과를 같이 보면서 대화하도록 비모달로 두어 뒤의 결과 화면을 계속 쓸 수 있다.
 * 화면을 덮는 모바일 시트일 때만 모달이 된다({@link useSheetModal}).
 * 닫아도 언마운트하지 않고 숨겨서, 다시 열거나 범위를 바꿨다 돌아와도 범위별 대화가 남는다.
 */
export default function TutorWindow({
  open,
  scopeId,
  focusSeq,
  portfolioId,
  data,
  issues,
  onSelectScope,
  onClose,
}: TutorWindowProps) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const modal = useSheetModal(windowRef, open);
  const scopes = scopesOf(data);
  const active =
    scopes.find((item) => item.scopeId === scopeId) ?? data.overview;
  // 한 번 본 범위의 대화는 숨긴 채로 마운트해 둔다.
  const [visited, setVisited] = useState<string[]>([]);
  if (open && !visited.includes(active.scopeId)) {
    setVisited([...visited, active.scopeId]);
  }

  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, focusSeq]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // 한글 조합을 취소하는 Esc는 창을 닫지 않는다.
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    onClose();
  }

  return (
    <div
      ref={windowRef}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal={modal || undefined}
      hidden={!open}
      onKeyDown={handleKeyDown}
      className={open ? WINDOW_CLASS_NAME : 'hidden'}
    >
      <WindowHeader titleId={titleId} titleRef={title} onClose={onClose} />
      <ScopeButtons
        label="챗봇과 읽을 범위"
        scopes={scopes}
        selectedScopeId={active.scopeId}
        onSelect={onSelectScope}
        className="flex gap-2 overflow-x-auto border-b border-border px-4 py-2"
      />
      {scopes
        .filter((item) => visited.includes(item.scopeId))
        .map((item) => (
          <TutorConversation
            key={item.scopeId}
            visible={open && item.scopeId === active.scopeId}
            portfolioId={portfolioId}
            scope={item}
            concepts={data.concepts}
            misconceptions={data.misconceptions}
            issues={issues}
          />
        ))}
    </div>
  );
}
