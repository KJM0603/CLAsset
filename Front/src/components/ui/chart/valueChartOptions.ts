import type { ApexOptions } from 'apexcharts';
import { resolveColor } from './chartColors';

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

export interface ValueChartInput {
  points: ValuePoint[];
  /** 시작 금액처럼 늘 보여야 하는 기준선. 축 범위에 포함된다. */
  baseline?: number;
  /** 같은 기간에 점선으로 겹쳐 그릴 비교 계열 */
  overlay?: { label: string; points: ValuePoint[] };
  /** 음영으로 표시할 구간. 순서대로 1부터 번호를 붙인다. */
  intervals?: ValueInterval[];
  seriesLabel: string;
  formatValue: (value: number) => string;
  formatDate: (date: string) => string;
  /**
   * 툴팁이 열릴 때 호출한다. ApexCharts는 키보드 이동에 차트 이벤트를 주지 않고
   * 툴팁만 갱신하므로, 마우스와 방향키를 함께 받는 경로는 이곳뿐이다.
   */
  onActive?: (point: ValuePoint) => void;
}

interface Series {
  name: string;
  type: 'line' | 'area';
  data: (number | null)[];
}

/** 구간 경계를 그래프에 실제로 있는 날짜(거래일)로 맞춘다. 범위를 벗어나면 null */
function snapInterval(dates: string[], interval: ValueInterval) {
  const x1 = dates.find((date) => date >= interval.startDate);
  const x2 = [...dates].reverse().find((date) => date <= interval.endDate);
  return x1 && x2 && x1 <= x2 ? { x1, x2 } : null;
}

/**
 * 비교 계열을 기준 계열의 날짜 축에 맞춘다. ApexCharts의 카테고리 축은 계열을
 * 인덱스로 정렬하므로 날짜 집합이 다르면 값이 다른 날짜에 붙는다.
 * 빈 날짜는 앞값으로 채운다. null을 남기면 그 뒤가 아예 그려지지 않는다.
 */
function alignToDates(dates: string[], points: ValuePoint[]) {
  const byDate = new Map(points.map((point) => [point.date, point.value]));
  let carry = points[0]?.value ?? null;
  return dates.map((date) => {
    const value = byDate.get(date);
    if (value !== undefined) carry = value;
    return carry;
  });
}

function extent(values: number[]) {
  return values.reduce(
    (range, value) => ({
      min: Math.min(range.min, value),
      max: Math.max(range.max, value),
    }),
    { min: Infinity, max: -Infinity },
  );
}

/**
 * 일별 평가금액 그래프의 ApexCharts 옵션을 만든다.
 * 축을 계열마다 따로 두지 않는다. 축이 어긋나면 비교가 아니라 착시다.
 */
export function buildValueChartOptions({
  points,
  baseline,
  overlay,
  intervals = [],
  seriesLabel,
  formatValue,
  formatDate,
  onActive,
}: ValueChartInput): ApexOptions {
  const dates = points.map((point) => point.date);
  const mainData = points.map((point) => point.value);
  const overlayData =
    overlay && overlay.points.length > 0
      ? alignToDates(dates, overlay.points)
      : null;

  const primary = resolveColor('var(--color-primary)');
  const compare = resolveColor('var(--color-text-3)');

  // 기준선은 애노테이션이라 축 범위를 늘려 주지 않는다. 직접 감싸지 않으면 조용히 사라진다.
  const scaleValues = [...mainData];
  if (overlayData) {
    overlayData.forEach((value) => {
      if (value !== null) scaleValues.push(value);
    });
  }
  if (baseline !== undefined) scaleValues.push(baseline);
  const { min, max } = extent(scaleValues);
  const flat = min === max;

  // 비교선이 기준선 아래에 깔리도록 먼저 넣는다. 뒤에 넣은 계열이 위로 온다.
  const series: Series[] = [];
  const strokeWidth: number[] = [];
  const dashArray: number[] = [];
  const fillType: string[] = [];
  const colors: string[] = [];
  if (overlayData && overlay) {
    series.push({ name: overlay.label, type: 'line', data: overlayData });
    strokeWidth.push(2);
    dashArray.push(7);
    fillType.push('solid');
    colors.push(compare);
  }
  series.push({ name: seriesLabel, type: 'area', data: mainData });
  strokeWidth.push(3);
  dashArray.push(0);
  fillType.push('gradient');
  colors.push(primary);

  // 툴팁은 같은 지점에서도 여러 번 열린다. 이 클로저는 데이터가 바뀔 때만 새로 만들어진다.
  let lastActiveKey = '';

  const firstDate = dates[0];
  const lastDate = dates[dates.length - 1];

  return {
    chart: {
      type: 'line',
      width: '100%',
      height: '100%',
      fontFamily: 'inherit',
      parentHeightOffset: 0,
      animations: { enabled: false },
      toolbar: { show: false },
      zoom: { enabled: false },
    },
    series,
    colors,
    stroke: {
      curve: 'straight',
      width: strokeWidth,
      dashArray,
      lineCap: 'round',
    },
    fill: {
      type: fillType,
      gradient: {
        shade: 'light',
        type: 'vertical',
        shadeIntensity: 1,
        opacityFrom: 0.7,
        opacityTo: 0.9,
        stops: [0, 90, 100],
      },
    },
    markers: {
      size: 0,
      colors: [resolveColor('var(--color-card)')],
      strokeColors: colors,
      strokeWidth: 3,
      hover: { size: 5 },
    },
    dataLabels: { enabled: false },
    grid: {
      show: false,
      padding: { top: 16, right: 8, bottom: 0, left: 8 },
    },
    xaxis: {
      type: 'category',
      categories: dates,
      tickAmount: 2,
      tickPlacement: 'on',
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
      crosshairs: {
        stroke: { color: resolveColor('var(--color-border-strong)'), width: 1 },
      },
      labels: {
        rotate: 0,
        rotateAlways: false,
        trim: false,
        hideOverlappingLabels: false,
        // 양 끝 날짜만 읽는다. 사이 날짜는 선이 이미 보여 준다.
        formatter: (value: string) =>
          value === firstDate || value === lastDate ? formatDate(value) : '',
        style: {
          colors: resolveColor('var(--color-text-4)'),
          fontSize: '12px',
        },
      },
    },
    yaxis: {
      show: false,
      min: flat ? min - 1 : min,
      max: flat ? max + 1 : max,
    },
    annotations: {
      yaxis:
        baseline === undefined
          ? []
          : [
              {
                y: baseline,
                strokeDashArray: 6,
                borderColor: resolveColor('var(--color-text-4)'),
              },
            ],
      xaxis: intervals.flatMap((interval, index) => {
        const snapped = snapInterval(dates, interval);
        if (!snapped) return [];
        const color = resolveColor(interval.color);
        return [
          {
            x: snapped.x1,
            x2: snapped.x2,
            fillColor: color,
            opacity: 0.09,
            borderColor: 'transparent',
            label: {
              text: String(index + 1),
              position: 'top',
              orientation: 'horizontal',
              textAnchor: 'start',
              borderWidth: 0,
              offsetY: 14,
              style: {
                background: 'transparent',
                color,
                fontSize: '11px',
                fontWeight: 700,
              },
            },
          },
        ];
      }),
    },
    tooltip: {
      shared: true,
      intersect: false,
      // 툴팁 내용이 스크린 리더 안내문으로도 읽힌다. 날짜와 금액을 반드시 남긴다.
      custom: ({ dataPointIndex }: { dataPointIndex: number }) => {
        const point = points[dataPointIndex];
        if (!point) return '';
        const activeKey = `${point.date}:${point.value}`;
        if (activeKey !== lastActiveKey) {
          lastActiveKey = activeKey;
          onActive?.(point);
        }
        const compareValue = overlayData?.[dataPointIndex];
        const rows = [`${seriesLabel} ${formatValue(point.value)}`];
        if (overlay && compareValue !== null && compareValue !== undefined) {
          rows.push(`${overlay.label} ${formatValue(compareValue)}`);
        }
        return `<div class="rounded-panel bg-card px-3 py-2 text-caption text-text-2"><p class="font-semibold text-text-1">${formatDate(point.date)}</p>${rows
          .map((row) => `<p>${row}</p>`)
          .join('')}</div>`;
      },
    },
  };
}
