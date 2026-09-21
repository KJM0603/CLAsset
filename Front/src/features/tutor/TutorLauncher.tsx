import type { Ref } from 'react';
import antIdle from '@/assets/tutor/tutor-ant-idle.png';
import antSmile from '@/assets/tutor/tutor-ant-smile.png';

/** 기본 얼굴과 웃는 얼굴을 같은 자리에 겹친다. 글자 대신 버튼의 `aria-label`이 이름이라 그림은 장식이다. */
const ANT_CLASS_NAME =
  'absolute inset-0 size-full object-cover transition-opacity duration-150 motion-reduce:transition-none';

interface TutorLauncherProps {
  /** 채팅 창을 닫으면 이 버튼으로 포커스를 돌려놓는다. */
  ref?: Ref<HTMLButtonElement>;
  hintVisible: boolean;
  onOpen: () => void;
  onDismissHint: () => void;
}

/**
 * 결과 화면 오른쪽 아래에 떠 있는 튜터 런처. 모바일에서는 하단 내비(3.75rem)에 가리지 않게
 * 그 위로 띄우고, 내비보다 높고 모달(z-50)보다 낮은 층에 둔다.
 */
export default function TutorLauncher({
  ref,
  hintVisible,
  onOpen,
  onDismissHint,
}: TutorLauncherProps) {
  return (
    <div className="group/launcher pointer-events-none fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2 lg:right-6 lg:bottom-6">
      {hintVisible && (
        <div className="pointer-events-auto relative mb-1 flex max-w-[calc(100vw-2rem)] items-center rounded-panel border border-border bg-card pl-3 shadow-lg">
          {/* 개미가 하는 말로 보이도록 버튼 가운데를 가리키는 말풍선 꼬리. */}
          <span
            aria-hidden="true"
            className="absolute right-[1.875rem] -bottom-1.5 size-3 rotate-45 border-r border-b border-border bg-card"
          />
          <button
            type="button"
            onClick={onOpen}
            className="min-h-touch py-2 text-left text-caption font-semibold text-text-1"
          >
            저는 AI 챗봇이에요. 이 결과, 같이 읽어 볼까요?
          </button>
          <button
            type="button"
            aria-label="안내 닫기"
            onClick={onDismissHint}
            className="flex size-touch shrink-0 items-center justify-center rounded-control text-text-3 hover:text-text-1"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4">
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
      )}
      <button
        ref={ref}
        type="button"
        aria-label="AI 챗봇 열기"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="group/button pointer-events-auto relative size-18 rounded-full transition-transform group-hover/launcher:scale-105 motion-reduce:transition-none"
      >
        <span className="absolute inset-0 overflow-hidden rounded-full border-2 border-primary bg-tint shadow-lg">
          {/* 두 장을 겹쳐 두고 투명도만 바꿔서, 올렸을 때 웃는 얼굴을 새로 내려받느라 깜빡이지 않게 한다. */}
          <img
            src={antIdle}
            alt=""
            draggable={false}
            className={`${ANT_CLASS_NAME} group-hover/launcher:opacity-0 group-focus-visible/button:opacity-0 group-active/button:opacity-0`}
          />
          <img
            src={antSmile}
            alt=""
            draggable={false}
            className={`${ANT_CLASS_NAME} opacity-0 group-hover/launcher:opacity-100 group-focus-visible/button:opacity-100 group-active/button:opacity-100`}
          />
        </span>
        {/* 안내 말풍선이 사라진 뒤에도 이 개미가 AI 챗봇이라는 걸 알 수 있게 이름표를 늘 붙여 둔다. */}
        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-xs font-bold whitespace-nowrap text-white shadow">
          AI 챗봇
        </span>
      </button>
    </div>
  );
}
