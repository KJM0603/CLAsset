import {
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { buttonClassName } from '@/components/ui/buttonStyles';

interface CompletionAction {
  label: string;
  to: string;
}

interface ChapterCompletionDialogProps {
  badge?: string;
  image: string;
  imageAlt: string;
  title: ReactNode;
  description?: string;
  rows: { label: string; value: string }[];
  primary: CompletionAction;
  secondary: CompletionAction;
  onClose: () => void;
}

const confettiColors = [
  '#3182f6',
  '#1b64da',
  '#8bbcf7',
  '#f2c66d',
  '#e5825c',
  '#5fc79a',
];

const CONFETTI_PER_SIDE = 20;

/**
 * 조각마다 다른 방향·거리·회전을 CSS 변수로 준다.
 * 같은 경로로 날면 한 줄기로 보여 축하 효과가 나지 않는다. 난수 대신 인덱스로 정해 렌더마다 같다.
 */
function confettiStyle(side: 'left' | 'right', index: number): CSSProperties {
  const direction = side === 'left' ? 1 : -1;
  const spread = index / (CONFETTI_PER_SIDE - 1);
  return {
    '--dx': `${direction * (3 + spread * 16)}rem`,
    '--dy': `${-(7 + ((index * 7) % 9))}rem`,
    '--rot': `${direction * (280 + ((index * 53) % 420))}deg`,
    backgroundColor: confettiColors[index % confettiColors.length],
    animationDelay: `${(index % 5) * 0.06}s`,
  } as CSSProperties;
}

export default function ChapterCompletionDialog({
  badge,
  image,
  imageAlt,
  title,
  description,
  rows,
  primary,
  secondary,
  onClose,
}: ChapterCompletionDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      dialog.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? [],
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {(['left', 'right'] as const).map((side) => (
        <div
          key={side}
          aria-hidden="true"
          className={`completion-confetti completion-confetti-${side}`}
        >
          {Array.from({ length: CONFETTI_PER_SIDE }, (_, index) => (
            <span key={index} style={confettiStyle(side, index)} />
          ))}
        </div>
      ))}
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapter-completion-title"
        onKeyDown={handleKeyDown}
        className="completion-dialog relative z-10 flex max-h-[calc(100svh-1.5rem)] w-full flex-col overflow-hidden rounded-t-[1.25rem] bg-card shadow-2xl sm:max-w-[32.5rem] sm:rounded-modal"
      >
        <div className="relative flex shrink-0 flex-col items-center bg-gradient-to-b from-tint to-tint-weak px-5 pt-5 sm:px-8 sm:pt-8">
          <button
            ref={closeButton}
            type="button"
            aria-label="수료 팝업 닫기"
            onClick={onClose}
            className="absolute right-4 top-3.5 flex size-8 items-center justify-center rounded-full bg-white/75 text-text-2 sm:right-5 sm:top-4.5"
          >
            ✕
          </button>
          {badge && (
            <span className="rounded-full border border-tint-border bg-card px-3 py-1.5 text-caption font-bold text-primary-hover">
              {badge}
            </span>
          )}
          <img
            src={image}
            alt={imageAlt}
            className="mt-3 h-[9.375rem] w-auto object-contain sm:mt-4 sm:h-[11.75rem]"
          />
        </div>
        <div className="overflow-y-auto px-5 pb-5 pt-5 sm:px-8 sm:pb-8 sm:pt-6">
          <h2
            id="chapter-completion-title"
            className="whitespace-pre-line text-center text-title font-extrabold text-text-1"
          >
            {title}
          </h2>
          {description && (
            <p className="mt-2 text-center text-sm leading-7 text-text-2">
              {description}
            </p>
          )}
          <dl className="mt-5 overflow-hidden rounded-panel border border-border text-caption sm:text-sm">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-start justify-between gap-4 border-b border-surface-2 px-4 py-3.5 last:border-b-0"
              >
                <dt className="shrink-0 text-text-3">{row.label}</dt>
                <dd className="text-right font-semibold text-text-1">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-col gap-2.5">
            <Link to={primary.to} className={buttonClassName({ size: 'lg' })}>
              {primary.label}
            </Link>
            <Link
              to={secondary.to}
              className={buttonClassName({ variant: 'secondary', size: 'lg' })}
            >
              {secondary.label}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
