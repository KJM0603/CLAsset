import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import InlineFieldError from '@/components/ui/InlineFieldError';

interface DatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: string;
  max: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  errorMessage?: string;
  onBlur?: () => void;
}

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

function fromIso(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function toIso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function monthStart(value: string) {
  const date = fromIso(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addMonths(date: Date, amount: number) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1),
  );
}

function addDays(value: string, amount: number) {
  const date = fromIso(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return toIso(date);
}

function moveToMonth(value: string, amount: number) {
  const date = fromIso(value);
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return toIso(target);
}

function clamp(value: string, min: string, max: string) {
  return value < min ? min : value > max ? max : value;
}

function formatted(value: string) {
  return value ? value.replaceAll('-', '.') : '선택';
}

export default function DatePicker({
  label,
  value,
  onChange,
  min,
  max,
  id,
  required = false,
  disabled = false,
  errorMessage,
  onBlur,
}: DatePickerProps) {
  const generatedId = useId();
  const inputId = id ?? `date-picker-${generatedId}`;
  const labelId = `${inputId}-label`;
  const valueId = `${inputId}-value`;
  const errorId = `${inputId}-error`;
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());
  const [open, setOpen] = useState(false);
  const initialDate = clamp(value || max, min, max);
  const [viewMonth, setViewMonth] = useState(() => monthStart(initialDate));
  const [focusedDate, setFocusedDate] = useState(initialDate);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [onBlur, open]);

  useEffect(() => {
    if (open) dayRefs.current.get(focusedDate)?.focus();
  }, [focusedDate, open, viewMonth]);

  const years = useMemo(() => {
    const start = fromIso(min).getUTCFullYear();
    const end = fromIso(max).getUTCFullYear();
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [max, min]);

  const days = useMemo(() => {
    const first = new Date(viewMonth);
    first.setUTCDate(first.getUTCDate() - first.getUTCDay());
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(first);
      day.setUTCDate(first.getUTCDate() + index);
      return day;
    });
  }, [viewMonth]);

  const changeMonth = (next: Date) => {
    const nextIso = toIso(next);
    if (nextIso.slice(0, 7) < min.slice(0, 7)) return;
    if (nextIso.slice(0, 7) > max.slice(0, 7)) return;
    setViewMonth(next);
  };

  const close = (returnFocus = false) => {
    setOpen(false);
    onBlur?.();
    if (returnFocus) triggerRef.current?.focus();
  };

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), select:not(:disabled)',
      ) ?? [],
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleDayKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: string,
  ) => {
    const currentDay = fromIso(current);
    let next: string | null = null;
    if (event.key === 'ArrowLeft') next = addDays(current, -1);
    if (event.key === 'ArrowRight') next = addDays(current, 1);
    if (event.key === 'ArrowUp') next = addDays(current, -7);
    if (event.key === 'ArrowDown') next = addDays(current, 7);
    if (event.key === 'Home') next = addDays(current, -currentDay.getUTCDay());
    if (event.key === 'End')
      next = addDays(current, 6 - currentDay.getUTCDay());
    if (event.key === 'PageUp') next = moveToMonth(current, -1);
    if (event.key === 'PageDown') next = moveToMonth(current, 1);
    if (!next) return;
    event.preventDefault();
    const available = clamp(next, min, max);
    setFocusedDate(available);
    setViewMonth(monthStart(available));
  };

  const viewYear = viewMonth.getUTCFullYear();
  const viewMonthIndex = viewMonth.getUTCMonth();
  const previousDisabled =
    toIso(addMonths(viewMonth, -1)).slice(0, 7) < min.slice(0, 7);
  const nextDisabled =
    toIso(addMonths(viewMonth, 1)).slice(0, 7) > max.slice(0, 7);

  return (
    <div ref={containerRef} className="relative">
      <span
        id={labelId}
        className={[
          'mb-2 block text-caption font-semibold',
          disabled ? 'text-text-4' : 'text-text-1',
        ].join(' ')}
      >
        {label}
        {required && (
          <span aria-hidden="true" className="text-error">
            {' '}
            *
          </span>
        )}
      </span>
      <button
        ref={triggerRef}
        id={inputId}
        type="button"
        disabled={disabled}
        aria-labelledby={`${labelId} ${valueId}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={errorMessage ? errorId : undefined}
        aria-invalid={errorMessage ? true : undefined}
        onClick={() => {
          if (!open) {
            const nextFocus = clamp(value || max, min, max);
            setFocusedDate(nextFocus);
            setViewMonth(monthStart(nextFocus));
          }
          setOpen((previous) => !previous);
        }}
        className={[
          'flex h-control w-full items-center justify-between rounded-control border bg-card px-4 text-left text-body transition-colors disabled:cursor-not-allowed disabled:border-surface-3 disabled:bg-surface-1 disabled:text-text-disabled',
          value ? 'text-text-1' : 'text-text-disabled',
          errorMessage
            ? 'border-error hover:border-error focus-visible:border-error'
            : 'border-border hover:border-text-disabled focus-visible:border-primary',
        ].join(' ')}
      >
        <span id={valueId}>{formatted(value)}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 shrink-0 text-text-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" />
        </svg>
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="달력 닫기"
            onClick={() => close(true)}
            className="fixed inset-0 z-40 bg-black/35 sm:hidden"
          />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${label} 달력`}
            onKeyDown={handleDialogKeyDown}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[min(85dvh,38rem)] w-full overflow-y-auto rounded-t-3xl border border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg sm:absolute sm:top-[calc(100%+0.5rem)] sm:right-auto sm:bottom-auto sm:left-0 sm:z-40 sm:w-[min(22rem,calc(100vw-2rem))] sm:rounded-2xl"
          >
            <div className="mb-4 flex items-center gap-2">
              <button
                type="button"
                aria-label="이전 달"
                disabled={previousDisabled}
                onClick={() => changeMonth(addMonths(viewMonth, -1))}
                className="flex size-9 items-center justify-center rounded-lg text-title text-text-2 hover:bg-surface-2 disabled:text-text-disabled"
              >
                ‹
              </button>
              <select
                aria-label="연도"
                value={viewYear}
                onChange={(event) =>
                  changeMonth(
                    new Date(
                      Date.UTC(Number(event.target.value), viewMonthIndex, 1),
                    ),
                  )
                }
                className="h-9 flex-1 rounded-lg border border-border bg-card px-2 text-caption font-semibold text-text-1"
              >
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}년
                  </option>
                ))}
              </select>
              <select
                aria-label="월"
                value={viewMonthIndex}
                onChange={(event) =>
                  changeMonth(
                    new Date(Date.UTC(viewYear, Number(event.target.value), 1)),
                  )
                }
                className="h-9 flex-1 rounded-lg border border-border bg-card px-2 text-caption font-semibold text-text-1"
              >
                {Array.from({ length: 12 }, (_, month) => (
                  <option key={month} value={month}>
                    {month + 1}월
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="다음 달"
                disabled={nextDisabled}
                onClick={() => changeMonth(addMonths(viewMonth, 1))}
                className="flex size-9 items-center justify-center rounded-lg text-title text-text-2 hover:bg-surface-2 disabled:text-text-disabled"
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-7" aria-hidden="true">
              {weekdays.map((weekday, index) => (
                <span
                  key={weekday}
                  className={[
                    'flex h-8 items-center justify-center text-caption',
                    index === 0
                      ? 'text-error-text'
                      : index === 6
                        ? 'text-primary'
                        : 'text-text-3',
                  ].join(' ')}
                >
                  {weekday}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7" role="grid">
              {days.map((day) => {
                const iso = toIso(day);
                const outOfRange = iso < min || iso > max;
                const outsideMonth = day.getUTCMonth() !== viewMonthIndex;
                const selected = iso === value;
                return (
                  <button
                    key={iso}
                    ref={(element) => {
                      if (element) dayRefs.current.set(iso, element);
                      else dayRefs.current.delete(iso);
                    }}
                    type="button"
                    role="gridcell"
                    aria-label={`${day.getUTCFullYear()}년 ${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일`}
                    aria-selected={selected}
                    disabled={outOfRange}
                    tabIndex={iso === focusedDate ? 0 : -1}
                    onKeyDown={(event) => handleDayKeyDown(event, iso)}
                    onClick={() => {
                      onChange(iso);
                      close(true);
                    }}
                    className={[
                      'mx-auto flex size-10 items-center justify-center rounded-full text-caption transition-colors',
                      selected
                        ? 'bg-primary font-semibold text-white'
                        : 'hover:bg-primary-soft hover:text-primary-hover',
                      outsideMonth && !selected ? 'text-text-disabled' : '',
                      outOfRange
                        ? 'cursor-not-allowed text-text-disabled opacity-40 hover:bg-transparent'
                        : '',
                    ].join(' ')}
                  >
                    {day.getUTCDate()}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
      {errorMessage && (
        <InlineFieldError id={errorId}>{errorMessage}</InlineFieldError>
      )}
    </div>
  );
}
