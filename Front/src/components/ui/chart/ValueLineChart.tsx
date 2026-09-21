import { useEffect, useMemo } from 'react';
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
  useActiveTooltipDataPoints,
} from 'recharts';

export interface ValuePoint {
  /** YYYY-MM-DD */
  date: string;
  value: number;
}

export interface ValueInterval {
  id: string | number;
  startDate: string;
  endDate: string;
  /** CSS 색 문자열. 음영과 번호에 같이 쓴다. */
  color: string;
}

/** 날짜 한 개를 세로 점선으로 표시하는 마커(예: 리밸런싱 실행일). 그래프에 없는 날짜는 다음 거래일로 맞춘다. */
export interface ValueMarker {
  /** YYYY-MM-DD */
  date: string;
  label?: string;
}

interface ValueLineChartProps {
  points: ValuePoint[];
  /** 시작 금액처럼 늘 보여야 하는 기준선. 축 범위에 포함된다. */
  baseline?: number;
  /** 같은 기간에 점선으로 겹쳐 그릴 비교 계열 */
  overlay?: { label: string; points: ValuePoint[] };
  /** 음영으로 표시할 구간. 순서대로 1부터 번호를 붙인다. */
  intervals?: ValueInterval[];
  /** 세로 점선 마커. 축 범위 밖은 그리지 않는다. */
  markers?: ValueMarker[];
  /** 마우스나 방향키로 가리킨 지점이 바뀔 때. 상호작용이 끝나도 호출하지 않는다. */
  onActiveChange?: (point: ValuePoint) => void;
  /** 스크린 리더가 읽을 요약 */
  label: string;
  seriesLabel?: string;
  /** 크기는 항상 CSS로 준다. 기본은 와이어프레임 비율 760:288 */
  className?: string;
  formatValue?: (value: number) => string;
  formatDate?: (date: string) => string;
}

interface Row {
  date: string;
  value?: number;
  overlay?: number;
}

const defaultFormatValue = (value: number) =>
  `${new Intl.NumberFormat('ko-KR').format(value)}원`;
const defaultFormatDate = (date: string) => date.replaceAll('-', '.');

/** 구간 경계를 그래프에 실제로 있는 날짜(거래일)로 맞춘다. 범위를 벗어나면 null */
function snapInterval(dates: string[], interval: ValueInterval) {
  const x1 = dates.find((date) => date >= interval.startDate);
  const x2 = [...dates].reverse().find((date) => date <= interval.endDate);
  return x1 && x2 && x1 <= x2 ? { x1, x2 } : null;
}

function ActiveReporter({
  onActiveChange,
}: {
  onActiveChange: (point: ValuePoint) => void;
}) {
  const active = useActiveTooltipDataPoints<Row>();
  // 훅은 렌더마다 새 객체를 돌려주므로 참조가 아니라 값으로 비교해야 무한 갱신에 빠지지 않는다.
  const date = active?.[0]?.date;
  const value = active?.[0]?.value;
  useEffect(() => {
    if (date !== undefined && value !== undefined) {
      onActiveChange({ date, value });
    }
  }, [date, onActiveChange, value]);
  return null;
}

/**
 * 일별 평가금액 선 그래프. 기준선과 비교 계열은 날짜로 합쳐 같은 축에 그린다.
 * 축이 어긋나면 비교가 아니라 착시라서 계열마다 축을 따로 두지 않는다.
 */
export default function ValueLineChart({
  points,
  baseline,
  overlay,
  intervals = [],
  markers = [],
  onActiveChange,
  label,
  seriesLabel = '내 전략',
  className = 'aspect-[760/288]',
  formatValue = defaultFormatValue,
  formatDate = defaultFormatDate,
}: ValueLineChartProps) {
  const rows = useMemo(() => {
    const byDate = new Map<string, Row>();
    points.forEach((point) =>
      byDate.set(point.date, { date: point.date, value: point.value }),
    );
    overlay?.points.forEach((point) => {
      const row = byDate.get(point.date) ?? { date: point.date };
      byDate.set(point.date, { ...row, overlay: point.value });
    });
    // ISO 날짜 문자열은 사전순이 시간순이다.
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [overlay, points]);

  const dates = useMemo(() => rows.map((row) => row.date), [rows]);
  const edgeTicks =
    dates.length > 0 ? [dates[0]!, dates[dates.length - 1]!] : undefined;

  return (
    <figure aria-label={label} className={`m-0 w-full ${className}`}>
      <LineChart
        responsive
        width="100%"
        height="100%"
        data={rows}
        margin={{ top: 16, right: 8, bottom: 0, left: 8 }}
      >
        <XAxis
          dataKey="date"
          ticks={edgeTicks}
          tickFormatter={formatDate}
          tickLine={false}
          axisLine={false}
          tick={{ fontSize: 12, fill: 'var(--color-text-4)' }}
        />
        <YAxis hide domain={['auto', 'auto']} />
        {intervals.map((interval, index) => {
          const snapped = snapInterval(dates, interval);
          if (!snapped) return null;
          return (
            <ReferenceArea
              key={interval.id}
              x1={snapped.x1}
              x2={snapped.x2}
              fill={interval.color}
              fillOpacity={0.09}
              strokeOpacity={0}
              label={{
                value: String(index + 1),
                position: 'insideTopLeft',
                fill: interval.color,
                fontSize: 11,
                fontWeight: 700,
              }}
            />
          );
        })}
        {baseline !== undefined && (
          <ReferenceLine
            y={baseline}
            ifOverflow="extendDomain"
            stroke="var(--color-text-4)"
            strokeDasharray="6 5"
          />
        )}
        {markers.map((marker) => {
          const snapped = dates.find((date) => date >= marker.date);
          if (!snapped) return null;
          return (
            <ReferenceLine
              key={`marker-${marker.date}`}
              x={snapped}
              stroke="var(--color-text-4)"
              strokeDasharray="2 4"
              className="recharts-value-marker"
            />
          );
        })}
        <Tooltip
          formatter={(value) => formatValue(Number(value))}
          labelFormatter={(value) => formatDate(String(value))}
          cursor={{ stroke: 'var(--color-border-strong)' }}
          contentStyle={{
            borderRadius: 'var(--radius-panel)',
            borderColor: 'var(--color-border)',
            fontSize: 12,
          }}
        />
        {overlay && (
          <Line
            type="linear"
            dataKey="overlay"
            name={overlay.label}
            stroke="var(--color-text-3)"
            strokeWidth={2}
            strokeDasharray="7 5"
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        )}
        <Line
          type="linear"
          dataKey="value"
          name={seriesLabel}
          stroke="var(--color-primary)"
          strokeWidth={3}
          dot={false}
          activeDot={{ r: 5, strokeWidth: 3, fill: 'var(--color-card)' }}
          isAnimationActive={false}
        />
        {onActiveChange && <ActiveReporter onActiveChange={onActiveChange} />}
      </LineChart>
    </figure>
  );
}
