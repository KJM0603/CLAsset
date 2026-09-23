import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

interface HintPopoverProps {
  /** 아이콘 버튼의 이름. 무엇에 대한 설명인지를 담는다. */
  label: string;
  /** 펼쳤을 때 보여 줄 설명. */
  children: ReactNode;
  /**
   * warning은 읽을 때 조심할 점(!), info는 화면이 어떻게 만들어졌는지(i)다.
   * 주의가 아닌 설명까지 경고색으로 두면 경고가 흔해져 정작 주의할 곳이 묻힌다.
   */
  tone?: 'warning' | 'info';
}

const tones = {
  warning: {
    button: 'text-warning hover:bg-warning-bg',
    panel: 'border-warning-border bg-warning-bg text-warning-text',
  },
  info: {
    button: 'text-primary hover:bg-tint',
    panel: 'border-tint-border bg-tint-weak text-on-tint',
  },
} as const;

/** 펼친 설명이 화면 가장자리에 붙지 않게 남겨 두는 여백. */
const GUTTER = 12;

/**
 * 제목 옆에 붙는 (!)·(i) 아이콘. 눌러서 보조 설명을 펼친다.
 *
 * 마우스는 올리면, 키보드는 초점이 오면, 터치는 눌러서 연다. hover만으로 여는 툴팁은
 * 터치와 키보드에서 아예 닿을 수 없어 세 경로를 모두 연다. Escape와 바깥 누르기로 닫는다.
 *
 * 숨겨도 손해가 없는 설명에만 쓴다. 안 보면 화면을 잘못 읽게 되는 문장은 접지 말고 펼쳐 둔다.
 */
export default function HintPopover({
  label,
  children,
  tone = 'warning',
}: HintPopoverProps) {
  const panelId = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  /*
   * 누르기 직전 상태. click을 그냥 토글로 두면 터치에서는 초점이 먼저 들어와 열린 뒤에
   * click이 와 그 한 번의 탭이 열자마자 닫고, 마우스에서는 hover로 이미 열린 것을 닫는다.
   * 이 값이 click의 결과를 정한다.
   */
  const openBeforePress = useRef(false);

  /*
   * 아이콘은 제목 길이에 따라 어디로든 가므로, 펼친 설명이 아이콘 왼쪽 끝에 그대로 붙으면
   * 좁은 화면에서 오른쪽으로 넘친다. 펼친 뒤 재어 보고 화면 안으로 밀어 넣는다.
   */
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;

    const clamp = () => {
      panel.style.transform = '';
      const { left, right } = panel.getBoundingClientRect();
      /*
       * innerWidth가 아니라 clientWidth로 잰다. 모바일 브라우저는 넘친 내용까지 담으려고
       * innerWidth를 늘리는데, 넘친 것이 바로 이 설명이라 innerWidth로 재면 제 넘침을 못 본다.
       */
      const viewportWidth =
        document.documentElement.clientWidth || window.innerWidth;
      const overRight = right - (viewportWidth - GUTTER);
      const overLeft = GUTTER - left;
      const shift = overRight > 0 ? -overRight : overLeft > 0 ? overLeft : 0;
      if (shift !== 0) panel.style.transform = `translateX(${shift}px)`;
    };

    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [open]);

  // 터치로 열면 초점이 안 잡히는 기기가 있어 blur만으로는 닫히지 않는다.
  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: globalThis.PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    return () => document.removeEventListener('pointerdown', closeOnOutside);
  }, [open]);

  const onPointerEnter = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === 'mouse') setOpen(true);
  };
  const onPointerLeave = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === 'mouse') setOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    setOpen(false);
  };

  return (
    <span
      ref={wrapperRef}
      // 제목 글자 크기를 따라가도록 크기를 em으로 잡는다. ml은 제목과 아이콘 사이 숨 쉴 틈이다.
      className="relative ml-1.5 inline-block size-[0.8em] align-[0.02em]"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onFocus={() => {
          setOpen(true);
          // 초점만으로 열린 것을 Enter가 닫지 않게 한다. 키보드에는 누르기 직전 상태가 없다.
          openBeforePress.current = false;
        }}
        onBlur={() => setOpen(false)}
        onPointerDown={(event) => {
          // 마우스는 올리는 것만으로 이미 열려 있다. 열려 있다고 보면 클릭이 닫아 버린다.
          openBeforePress.current =
            event.pointerType === 'mouse' ? false : open;
        }}
        onClick={() => setOpen(!openBeforePress.current)}
        onKeyDown={onKeyDown}
        /*
         * 보이는 아이콘은 제목에 묻히지 않을 만큼만 두고, 누르는 자리는 손가락 기준인
         * spacing-touch까지 넓힌다. 실제 요소를 키우면 제목 줄 높이가 따라 늘어난다.
         */
        className={`relative flex size-full items-center justify-center rounded-full transition-colors ${tones[tone].button} after:absolute after:top-1/2 after:left-1/2 after:size-touch after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']`}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="size-full">
          <circle
            cx="10"
            cy="10"
            r="8.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          {tone === 'info' ? (
            <>
              <circle cx="10" cy="5.8" r="1.15" fill="currentColor" />
              <path
                d="M10 9.2v5.4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <path
                d="M10 5.4v5.4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="10" cy="14.2" r="1.15" fill="currentColor" />
            </>
          )}
        </svg>
      </button>
      {open && (
        <span
          ref={panelRef}
          id={panelId}
          role="note"
          className={`absolute top-full left-0 z-10 mt-2 block w-68 max-w-[calc(100vw-1.5rem)] rounded-control border p-4 text-caption font-normal shadow-control ${tones[tone].panel}`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
