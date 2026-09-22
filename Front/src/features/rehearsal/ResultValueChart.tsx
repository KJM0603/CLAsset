import { useMemo, useState } from 'react';
import ValueLineChart, {
  type ValuePoint,
} from '@/components/ui/chart/ValueLineChart';
import type { ExecutionResultResponse, ResultGraphResponse } from './types';
import { dottedDate, manwon, percent, valueTone } from './format';

type Range = 'all' | '1y' | '3y' | '5y';

const ranges: Array<{ value: Range; label: string }> = [
  { value: 'all', label: '전체' },
  { value: '1y', label: '1년' },
  { value: '3y', label: '3년' },
  { value: '5y', label: '5년' },
];

const rangeYears: Record<Exclude<Range, 'all'>, number> = {
  '1y': 1,
  '3y': 3,
  '5y': 5,
};

function dateValue(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

/** 종료일에서 연수만큼 거슬러 올라간 시각 */
function cutoffOf(endDate: string, years: number) {
  const end = new Date(`${endDate}T00:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() - years);
  return end.getTime();
}

/**
 * 구간은 종류와 상관없이 한 색으로 그린다. 예전에는 종류마다 색을 달리했는데, 범례가 없어
 * 규칙을 알 수 없는 데다 하락·상승이 둘 다 회색이라 색이 정보가 되지 못했다. 구간 구분은
 * 번호가, 종류 설명은 아래 구간 카드가 맡는다.
 *
 * 흰 숫자가 읽히도록 primary보다 진한 값을 쓴다(대비 6.3:1). 음영은 9%라 여전히 옅다.
 */
const INTERVAL_COLOR = 'var(--color-primary-hover)';

interface ResultValueChartProps {
  graph: ResultGraphResponse;
  intervals: ExecutionResultResponse['intervals'];
  initialAmount: number;
  /** 같은 기간에 겹쳐 그릴 비교 배분. 선택하지 않았으면 없다. */
  overlay?: { label: string; points: ResultGraphResponse['points'] };
  /** 리밸런싱 실행일. 세로 점선 마커로 그린다. */
  rebalanceDates?: string[];
}

export default function ResultValueChart({
  graph,
  intervals,
  initialAmount,
  overlay,
  rebalanceDates = [],
}: ResultValueChartProps) {
  const [pickedRange, setPickedRange] = useState<Range>('all');
  // 데이터 기간보다 넓은 버튼은 눌러도 화면이 그대로다. 아예 내린다.
  const visibleRanges = useMemo(() => {
    const first = graph.points[0]?.date;
    if (first === undefined) return [];
    return ranges.filter(
      (item) =>
        item.value === 'all' ||
        cutoffOf(graph.actualEndDate, rangeYears[item.value]) >
          dateValue(first),
    );
  }, [graph]);
  // 고를 수 있는 기간이 전체뿐이면 묶음 자체가 버튼이 아니다.
  const hasRangeChoice = visibleRanges.length > 1;
  // 다른 결과로 바뀌어 고른 기간이 사라지면 전체로 돌아간다.
  const range = visibleRanges.some((item) => item.value === pickedRange)
    ? pickedRange
    : 'all';
  // 마지막으로 가리킨 지점. 마우스가 떠나도 유지하고 기간을 바꿀 때만 비운다.
  const [active, setActive] = useState<ValuePoint | null>(null);
  const points = useMemo(() => {
    if (range === 'all') return graph.points;
    const cutoff = cutoffOf(graph.actualEndDate, rangeYears[range]);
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

  // 마커도 기준선과 같은 날짜 창만 쓴다.
  const markers = useMemo(() => {
    if (rebalanceDates.length === 0) return [];
    const from = points[0]?.date ?? graph.actualStartDate;
    const to = points.at(-1)?.date ?? graph.actualEndDate;
    return rebalanceDates
      .filter((date) => date >= from && date <= to)
      .map((date) => ({ date }));
  }, [graph, points, rebalanceDates]);

  const chartIntervals = intervals.map((interval) => ({
    id: interval.intervalId,
    startDate: interval.startDate,
    endDate: interval.endDate,
    color: INTERVAL_COLOR,
  }));

  const selected = active ?? points.at(-1);

  const summaries = useMemo(() => {
    const byYear = new Map<string, (typeof points)[number]>();
    points.forEach((point) => byYear.set(point.date.slice(0, 4), point));
    return [...byYear.entries()].map(([year, point]) => ({
      year,
      point,
      returnRate: point.value / initialAmount - 1,
    }));
  }, [initialAmount, points]);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-title text-text-1">일별 평가금액</h2>
          <p className="mt-1 text-caption text-text-3">
            선 위를 움직이거나 방향키로 날짜별 금액을 확인하세요.
          </p>
        </div>
        {hasRangeChoice && (
          <div
            className="inline-flex rounded-control bg-surface-2 p-1"
            aria-label="그래프 조회 기간"
          >
            {visibleRanges.map((item) => (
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
                  setPickedRange(item.value);
                  setActive(null);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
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

      <ValueLineChart
        points={points}
        baseline={initialAmount}
        overlay={
          overlay ? { label: overlay.label, points: overlayPoints } : undefined
        }
        intervals={chartIntervals}
        markers={markers}
        onActiveChange={setActive}
        zoomable
        label={
          overlay
            ? `일별 평가금액 그래프. 내 전략과 ${overlay.label}을 함께 보여줍니다. 좌우 방향키로 날짜를 이동할 수 있습니다.`
            : '일별 평가금액 그래프. 좌우 방향키로 날짜를 이동할 수 있습니다.'
        }
        className="mt-2 aspect-[760/288] touch-pan-y"
        formatValue={manwon}
        formatDate={dottedDate}
      />

      {(overlay || markers.length > 0) && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-caption text-text-3">
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-0.5 w-6 rounded-full bg-primary"
            />
            내 전략
          </li>
          {overlay && (
            <li className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-0 w-6 border-t-2 border-dashed border-text-3"
              />
              {overlay.label}
            </li>
          )}
          {markers.length > 0 && (
            <li className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-0 border-l-2 border-dashed border-text-4"
              />
              리밸런싱 실행일 {markers.length}회
            </li>
          )}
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
