/** 한 쪽에 보여 줄 전략 수. 보관함 목록과 전략 고르기 모달이 같은 규칙을 쓴다. */
export const CARDS_PER_PAGE = 3;

/** 정렬 버튼 묶음. 고른 값은 aria-pressed로 읽힌다. */
export function SortToggle<Key extends string>({
  options,
  value,
  onChange,
  label = '정렬',
}: {
  options: Array<{ key: Key; label: string }>;
  value: Key;
  onChange: (key: Key) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="hidden text-caption text-text-4 sm:inline">{label}</span>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          className={`min-h-10 rounded-control border px-3.5 text-caption transition-colors ${
            value === option.key
              ? 'border-primary bg-tint-weak font-semibold text-primary-hover'
              : 'border-border bg-card text-text-3 hover:bg-surface-1'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** 쪽 번호가 열 개를 넘으면 앞뒤만 남기고 가운데를 줄임표로 접는다. */
export function pageNumbers(pageCount: number, current: number) {
  if (pageCount <= 10)
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  const around = [current - 1, current, current + 1].filter(
    (number) => number > 1 && number < pageCount,
  );
  const numbers = [...new Set([1, ...around, pageCount])].sort((a, b) => a - b);
  return numbers.flatMap((number, index) =>
    index > 0 && number - numbers[index - 1]! > 1
      ? ['ellipsis' as const, number]
      : [number],
  );
}

export default function Pager({
  pageCount,
  current,
  onChange,
  label,
  className = 'mt-5',
}: {
  pageCount: number;
  current: number;
  onChange: (page: number) => void;
  /** 쪽 이동 묶음을 읽어 줄 이름. 한 화면에 둘 이상 있으면 서로 다르게 준다. */
  label: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav
      aria-label={label}
      className={`flex items-center justify-center gap-1.5 ${className}`}
    >
      {pageNumbers(pageCount, current).map((number, index) =>
        number === 'ellipsis' ? (
          <span
            key={`ellipsis-${index}`}
            aria-hidden="true"
            className="px-1 text-caption text-text-4"
          >
            …
          </span>
        ) : (
          <button
            key={number}
            type="button"
            aria-current={number === current ? 'page' : undefined}
            onClick={() => onChange(number)}
            className={`size-9 rounded-control border text-caption transition-colors ${
              number === current
                ? 'border-primary bg-tint-weak font-bold text-primary-hover'
                : 'border-border bg-card text-text-2 hover:bg-surface-1'
            }`}
          >
            {number}
          </button>
        ),
      )}
    </nav>
  );
}
