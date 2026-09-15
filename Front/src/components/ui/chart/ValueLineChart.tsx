import { useMemo } from 'react';
import {
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface ValuePoint {
  /** YYYY-MM-DD */
  date: string;
  value: number;
}

interface ValueLineChartProps {
  points: ValuePoint[];
  /** 시작 금액처럼 늘 보여야 하는 기준선. 축 범위에 포함된다. */
  baseline?: number;
  /** 같은 기간에 점선으로 겹쳐 그릴 비교 계열 */
  overlay?: { label: string; points: ValuePoint[] };
  /** 스크린 리더가 읽을 요약 */
  label: string;
  seriesLabel?: string;
  /** 높이(px). 너비는 부모를 채운다. */
  height?: number;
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

/**
 * 일별 평가금액 선 그래프. 기준선과 비교 계열은 날짜로 합쳐 같은 축에 그린다.
 * 축이 어긋나면 비교가 아니라 착시라서 계열마다 축을 따로 두지 않는다.
 */
export default function ValueLineChart({
  points,
  baseline,
  overlay,
  label,
  seriesLabel = '내 전략',
  height = 300,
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

  const edgeTicks =
    rows.length > 0 ? [rows[0]!.date, rows[rows.length - 1]!.date] : undefined;

  return (
    <figure aria-label={label} className="m-0 w-full" style={{ height }}>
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
          interval="preserveStartEnd"
        />
        <YAxis hide domain={['auto', 'auto']} />
        {baseline !== undefined && (
          <ReferenceLine
            y={baseline}
            ifOverflow="extendDomain"
            stroke="var(--color-text-4)"
            strokeDasharray="6 5"
          />
        )}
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
      </LineChart>
    </figure>
  );
}
