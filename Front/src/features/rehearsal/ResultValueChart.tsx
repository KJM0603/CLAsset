import {
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { ExecutionResultResponse, ResultGraphResponse } from './types';
import { dottedDate, manwon, percent, valueTone } from './format';

type Range = 'all' | '1y' | '3y';

const ranges: Array<{ value: Range; label: string }> = [
  { value: 'all', label: '전체' },
  { value: '1y', label: '1년' },
  { value: '3y', label: '3년' },
];

function dateValue(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function intervalColor(types: string[]) {
  if (types.includes('MDD')) return 'var(--color-primary)';
  if (types.includes('DOWN20')) return 'var(--color-text-4)';
  return 'var(--color-border-strong)';
}

interface ResultValueChartProps {
  graph: ResultGraphResponse;
  intervals: ExecutionResultResponse['intervals'];
  initialAmount: number;
  /** 같은 기간에 겹쳐 그릴 비교 배분. 선택하지 않았으면 없다. */
  overlay?: { label: string; points: ResultGraphResponse['points'] };
}

export default function ResultValueChart({
  graph,
  intervals,
  initialAmount,
  overlay,
}: ResultValueChartProps) {
  const [range, setRange] = useState<Range>('all');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const points = useMemo(() => {
    if (range === 'all') return graph.points;
    const end = new Date(`${graph.actualEndDate}T00:00:00Z`);
    end.setUTCFullYear(end.getUTCFullYear() - (range === '1y' ? 1 : 3));
    const cutoff = end.getTime();
    const filtered = graph.points.filter(
      (point) => dateValue(point.date) >= cutoff,
    );
    return filtered.length > 1 ? filtered : graph.points.slice(-2);
  }, [graph, range]);

  // 겹쳐 그리는 비교선은 기준선과 같은 날짜 창만 쓴다. 축이 어긋나면 비교가 아니라 착시다.
  const overlayPoints = useMemo(() => {
    if (!overlay) return [];
    const from = dateValue(points[0]?.date ?? graph.actualStartDate);
    const to = dateValue(points.at(-1)?.date ?? graph.actualEndDate);
    return overlay.points.filter((point) => {
      const value = dateValue(point.date);
      return value >= from && value <= to;
    });
  }, [graph, overlay, points]);

  const selected = points[selectedIndex ?? points.length - 1];
  const width = 760;
  const height = 300;
  const plot = { left: 18, right: 18, top: 22, bottom: 34 };
  const values = [
    ...points.map((point) => point.value),
    ...overlayPoints.map((point) => point.value),
    initialAmount,
  ];
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padding = Math.max((rawMax - rawMin) * 0.12, rawMax * 0.01, 1);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const start = dateValue(points[0]?.date ?? graph.actualStartDate);
  const end = dateValue(points.at(-1)?.date ?? graph.actualEndDate);
  const timeSpan = Math.max(end - start, 1);
  const x = (date: string) =>
    plot.left +
    ((dateValue(date) - start) / timeSpan) * (width - plot.left - plot.right);
  const y = (value: number) =>
    plot.top +
    ((max - value) / (max - min)) * (height - plot.top - plot.bottom);
  const line = points
    .map((point) => `${x(point.date)},${y(point.value)}`)
    .join(' ');
  const overlayLine = overlayPoints
    .map((point) => `${x(point.date)},${y(point.value)}`)
    .join(' ');
  const selectedX = selected ? x(selected.date) : plot.left;
  const selectedY = selected ? y(selected.value) : plot.top;

  const summaries = useMemo(() => {
    const byYear = new Map<string, (typeof points)[number]>();
    points.forEach((point) => byYear.set(point.date.slice(0, 4), point));
    return [...byYear.entries()].map(([year, point]) => ({
      year,
      point,
      returnRate: point.value / initialAmount - 1,
    }));
  }, [initialAmount, points]);

  function chooseNearest(clientX: number, element: SVGSVGElement) {
    const rect = element.getBoundingClientRect();
    const cursor = ((clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    points.forEach((point, index) => {
      const nextDistance = Math.abs(x(point.date) - cursor);
      if (nextDistance < distance) {
        nearest = index;
        distance = nextDistance;
      }
    });
    setSelectedIndex(nearest);
  }

  function handlePointer(event: PointerEvent<SVGSVGElement>) {
    chooseNearest(event.clientX, event.currentTarget);
  }

  function handleKeyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = selectedIndex ?? points.length - 1;
    setSelectedIndex(
      Math.max(
        0,
        Math.min(
          points.length - 1,
          current + (event.key === 'ArrowLeft' ? -1 : 1),
        ),
      ),
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-title text-text-1">일별 평가금액</h2>
          <p className="mt-1 text-caption text-text-3">
            선 위를 움직이거나 방향키로 날짜별 금액을 확인하세요.
          </p>
        </div>
        <div
          className="inline-flex rounded-control bg-surface-2 p-1"
          aria-label="그래프 조회 기간"
        >
          {ranges.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`min-h-9 rounded-lg px-3 text-caption font-semibold ${
                range === item.value
                  ? 'bg-card text-primary-hover shadow-control'
                  : 'text-text-3'
              }`}
              aria-pressed={range === item.value}
              onClick={() => {
                setRange(item.value);
                setSelectedIndex(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div
          className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1"
          aria-live="polite"
        >
          <strong className="text-subtitle text-text-1">
            {manwon(selected.value)}
          </strong>
          <span className="text-caption text-text-3">
            {dottedDate(selected.date)} · 시작금 대비{' '}
            <span className={valueTone(selected.value / initialAmount - 1)}>
              {percent(selected.value / initialAmount - 1)}
            </span>
          </span>
        </div>
      )}

      <svg
        className="mt-2 h-auto w-full touch-pan-y"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          overlay
            ? `일별 평가금액 그래프. 내 전략과 ${overlay.label}을 함께 보여줍니다. 좌우 방향키로 날짜를 이동할 수 있습니다.`
            : '일별 평가금액 그래프. 좌우 방향키로 날짜를 이동할 수 있습니다.'
        }
        tabIndex={0}
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onKeyDown={handleKeyboard}
      >
        {[0.2, 0.5, 0.8].map((position) => (
          <line
            key={position}
            x1={plot.left}
            x2={width - plot.right}
            y1={plot.top + position * (height - plot.top - plot.bottom)}
            y2={plot.top + position * (height - plot.top - plot.bottom)}
            stroke="var(--color-surface-3)"
            strokeWidth="1"
          />
        ))}
        {intervals.map((interval, index) => {
          const left = Math.max(plot.left, x(interval.startDate));
          const right = Math.min(width - plot.right, x(interval.endDate));
          if (right <= plot.left || left >= width - plot.right || right < left)
            return null;
          const color = intervalColor(interval.types);
          return (
            <g key={interval.intervalId}>
              <rect
                x={left}
                y={plot.top}
                width={Math.max(right - left, 3)}
                height={height - plot.top - plot.bottom}
                fill={color}
                opacity="0.09"
              />
              <text
                x={left + 5}
                y={plot.top + 14}
                fill={color}
                fontSize="11"
                fontWeight="700"
              >
                {index + 1}
              </text>
            </g>
          );
        })}
        <line
          x1={plot.left}
          x2={width - plot.right}
          y1={y(initialAmount)}
          y2={y(initialAmount)}
          stroke="var(--color-text-4)"
          strokeDasharray="6 5"
        />
        {overlayLine && (
          <polyline
            points={overlayLine}
            fill="none"
            stroke="var(--color-text-3)"
            strokeWidth="2"
            strokeDasharray="7 5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        <polyline
          points={line}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <line
          x1={selectedX}
          x2={selectedX}
          y1={plot.top}
          y2={height - plot.bottom}
          stroke="var(--color-border-strong)"
        />
        <circle
          cx={selectedX}
          cy={selectedY}
          r="5"
          fill="var(--color-card)"
          stroke="var(--color-primary)"
          strokeWidth="3"
        />
        <text
          x={plot.left}
          y={height - 10}
          fill="var(--color-text-4)"
          fontSize="12"
        >
          {dottedDate(points[0]?.date ?? '')}
        </text>
        <text
          x={width - plot.right}
          y={height - 10}
          fill="var(--color-text-4)"
          fontSize="12"
          textAnchor="end"
        >
          {dottedDate(points.at(-1)?.date ?? '')}
        </text>
      </svg>

      {overlay && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-caption text-text-3">
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-0.5 w-6 rounded-full bg-primary"
            />
            내 전략
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-0 w-6 border-t-2 border-dashed border-text-3"
            />
            {overlay.label}
          </li>
        </ul>
      )}

      <div className="mt-4 border-t border-border pt-4">
        <h3 className="text-subtitle text-text-1">연도별 마지막 평가금액</h3>
        <div className="mt-3 overflow-hidden rounded-panel border border-border">
          {summaries.map(({ year, point, returnRate }) => (
            <div
              key={year}
              className="grid grid-cols-[1fr_auto] items-center gap-4 border-b border-border px-4 py-3 last:border-0 sm:grid-cols-[1fr_1fr_1fr]"
            >
              <span className="text-body font-semibold text-text-1">
                {year}년
              </span>
              <span className="hidden text-right text-caption text-text-3 sm:block">
                {dottedDate(point.date)}
              </span>
              <span className="text-right text-body text-text-2">
                {manwon(point.value)}{' '}
                <small className={valueTone(returnRate)}>
                  {percent(returnRate)}
                </small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
