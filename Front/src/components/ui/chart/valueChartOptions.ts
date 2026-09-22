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
  /**
   * CSS 색 문자열. 음영과 번호 배지에 같이 쓴다.
   * 배지 배경이 되므로 흰 숫자가 읽히는 진한 색을 넘긴다.
   */
  color: string;
}

/** 날짜 한 개를 세로 점선으로 표시하는 마커(예: 리밸런싱 실행일). 그래프에 없는 날짜는 다음 거래일로 맞춘다. */
export interface ValueMarker {
  /** YYYY-MM-DD */
  date: string;
  label?: string;
}

export interface ValueChartInput {
  points: ValuePoint[];
  /** 시작 금액처럼 늘 보여야 하는 기준선. 축 범위에 포함된다. */
  baseline?: number;
  /** 같은 기간에 점선으로 겹쳐 그릴 비교 계열 */
  overlay?: { label: string; points: ValuePoint[] };
  /** 음영으로 표시할 구간. 순서대로 1부터 번호를 붙인다. */
  intervals?: ValueInterval[];
  /** 세로 점선으로 표시할 날짜. 축 범위 밖은 그리지 않는다. */
  dateMarkers?: ValueMarker[];
  seriesLabel: string;
  formatValue: (value: number) => string;
  formatDate: (date: string) => string;
  /**
   * 툴팁이 열릴 때 호출한다. ApexCharts는 키보드 이동에 차트 이벤트를 주지 않고
   * 툴팁만 갱신하므로, 마우스와 방향키를 함께 받는 경로는 이곳뿐이다.
   */
  onActive?: (point: ValuePoint) => void;
  /** 휠로 x축을 확대하고 드래그로 좌우로 움직일 수 있게 한다. 되돌리기 컨트롤이 함께 붙는다. */
  zoomable?: boolean;
  /** 확대 구간이 바뀔 때. 전체로 돌아오면 null */
  onZoom?: (window: ValueZoomWindow | null) => void;
}

export interface ValueZoomWindow {
  /** 거래일 인덱스 */
  from: number;
  to: number;
}

interface Series {
  name: string;
  type: 'line' | 'area';
  /** [거래일 인덱스, 값] */
  data: [number, number | null][];
}

/**
 * 구간 경계를 그래프에 실제로 있는 거래일로 맞춘다. 범위를 벗어나면 null.
 * ApexCharts의 카테고리 축 애노테이션은 날짜 문자열을 찾지 못해 폭 0으로 그려지므로
 * 경계를 인덱스로 돌려준다.
 */
function snapInterval(dates: string[], interval: ValueInterval) {
  const from = dates.findIndex((date) => date >= interval.startDate);
  let to = -1;
  for (let index = dates.length - 1; index >= 0; index -= 1) {
    if (dates[index]! <= interval.endDate) {
      to = index;
      break;
    }
  }
  return from !== -1 && to !== -1 && from <= to ? { from, to } : null;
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
  // 점이 없으면 reduce가 Infinity를 남겨 축이 NaN이 된다.
  if (values.length === 0) return { min: 0, max: 1 };
  return values.reduce(
    (range, value) => ({
      min: Math.min(range.min, value),
      max: Math.max(range.max, value),
    }),
    { min: Infinity, max: -Infinity },
  );
}

/**
 * 확대 하한. 거래일 한 주치는 남겨야 꺾이는 모양이 보인다. 한두 칸까지 허용하면 직선 하나만
 * 남아 그래프로 읽히지 않는다. 데이터가 이보다 짧으면 전체 기간이 하한이 된다.
 */
const MIN_ZOOM_SPAN = 5;

/**
 * 확대 창을 데이터 안에, 하한 이상으로 잡아 준다.
 *
 * 축이 거래일 인덱스라 창이 좁아지거나 데이터 밖으로 나가면 화면에 점이 하나도 없다. 그러면
 * ApexCharts가 화면 밖 점들만 이어 그려서 그래프가 사라진 것처럼 보인다. 드래그 확대는
 * 선택 영역을 그대로 축 범위로 삼고 최소 폭도 데이터 경계도 보지 않으므로 여기서 막는다.
 *
 * 폭은 정수로 반올림하지 않는다. 반올림하면 가장 깊게 확대한 상태에서 휠을 조금씩 굴릴 때
 * 늘어난 폭이 매번 같은 칸으로 되돌아가 축소가 먹지 않는다.
 */
function clampZoomWindow(lastIndex: number, rawMin: number, rawMax: number) {
  const span = Math.min(Math.max(rawMax - rawMin, MIN_ZOOM_SPAN), lastIndex);
  /*
   * 하한까지 넓힐 때는 요청한 구간의 가운데를 지킨다. 왼쪽 끝에 붙여 넓히면 하한에 닿은 뒤
   * 휠을 굴릴 때마다 창이 커서 쪽으로 밀려 그래프가 옆으로 흐른다. 가운데를 지키면 커서가
   * 그래프 가운데일 때 창이 제자리에 서고, 치우쳤을 때도 밀리는 폭이 확 줄어든다.
   * 하한보다 넓은 구간은 가운데를 지켜도 요청한 값 그대로다.
   */
  const center = (rawMin + rawMax) / 2;
  const min = Math.min(Math.max(center - span / 2, 0), lastIndex - span);
  return { min, max: min + span };
}

/** 구간 번호 배지 한 단의 높이(px). 13px 글자에 위아래 패딩을 더한 크기다. */
const BADGE_ROW_HEIGHT = 22;

/**
 * 배지를 놓을 단을 고른다. 이미 놓인 배지와 minGap 안에 붙으면 아래 단으로 내린다.
 * 구간은 최대 셋(MDD·DOWN20·UP20)이라 두 단이면 충분하고, 두 단 다 걸리면 첫 단에 둔다.
 * 간격을 인덱스로 재므로 화면 폭을 몰라도 판단할 수 있다.
 */
function takeBadgeRow(rows: number[][], at: number, minGap: number) {
  const row = rows.findIndex((placed) =>
    placed.every((placedAt) => Math.abs(placedAt - at) >= minGap),
  );
  const chosen = row === -1 ? 0 : row;
  rows[chosen]?.push(at);
  return chosen;
}

/**
 * 팬 모드를 켜는 내부 경로. 드래그를 이동으로 돌리는 공개 옵션이 없어 툴바 인스턴스를
 * 직접 부른다. 모양이 바뀌면 조용히 건너뛰고 기존 동작(드래그 확대)으로 남는다.
 */
type PanToggle = {
  ctx?: {
    toolbar?: { enableZoomPanFromToolbar?: (mode: 'pan' | 'zoom') => void };
  };
};

/** 확대 훅은 타입이 boolean|void지만 런타임은 돌려준 범위를 그대로 쓴다. */
type BeforeZoom = NonNullable<
  NonNullable<ApexOptions['chart']>['events']
>['beforeZoom'];

/**
 * 일별 평가금액 그래프의 ApexCharts 옵션을 만든다.
 * 축을 계열마다 따로 두지 않는다. 축이 어긋나면 비교가 아니라 착시다.
 */
export function buildValueChartOptions({
  points,
  baseline,
  overlay,
  intervals = [],
  dateMarkers = [],
  seriesLabel,
  formatValue,
  formatDate,
  onActive,
  zoomable = false,
  onZoom,
}: ValueChartInput): ApexOptions {
  const dates = points.map((point) => point.date);
  // 축 범위이자 확대 창의 상한. 점이 하나뿐이어도 축이 0폭이 되지 않게 최소 1을 둔다.
  const lastIndex = Math.max(dates.length - 1, 1);
  const mainData = points.map((point) => point.value);
  const mainSeries = mainData.map((value, index): [number, number] => [
    index,
    value,
  ]);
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
  // 아래쪽에 여백을 둔다. 축이 값에 딱 붙으면 면이 선에 붙어 깊이가 보이지 않는다.
  const span = max - min;
  const bottom = span > 0 ? min - span * 0.15 : min - 1;
  const top = span > 0 ? max : max + 1;

  // 비교선이 기준선 아래에 깔리도록 먼저 넣는다. 뒤에 넣은 계열이 위로 온다.
  const series: Series[] = [];
  const strokeWidth: number[] = [];
  const dashArray: number[] = [];
  const fillType: string[] = [];
  const colors: string[] = [];
  if (overlayData && overlay) {
    series.push({
      name: overlay.label,
      type: 'line',
      data: overlayData.map((value, index): [number, number | null] => [
        index,
        value,
      ]),
    });
    strokeWidth.push(2);
    dashArray.push(7);
    fillType.push('solid');
    colors.push(compare);
  }
  series.push({ name: seriesLabel, type: 'area', data: mainSeries });
  strokeWidth.push(3);
  dashArray.push(0);
  fillType.push('gradient');
  colors.push(primary);

  /*
   * 배지 폭은 좁은 화면(플롯 약 343px)에서 전체 폭의 6%쯤 된다. 여유를 둬 7% 안에 붙은
   * 배지는 아래 단으로 내린다. 데스크톱에서는 겹치지 않아도 가끔 내려가지만 어색하지 않다.
   */
  const badgeMinGap = lastIndex * 0.07;
  const badgeRows: number[][] = [[], []];

  /** 보이는 구간을 거래일 인덱스로 알린다. 전체가 보이면 null. */
  const reportWindow = (options?: {
    xaxis?: { min?: number; max?: number };
  }) => {
    const last = dates.length - 1;
    const rawFrom = options?.xaxis?.min ?? 0;
    const rawTo = options?.xaxis?.max ?? last;
    const from = Math.max(0, Math.min(Math.round(rawFrom), last));
    // 한 점까지 좁혀지면 날짜 행이 같은 날짜를 두 번 적는다. 최소 한 칸은 남긴다.
    const to = Math.min(last, Math.max(Math.round(rawTo), from + 1));
    onZoom?.(from <= 0 && to >= last ? null : { from, to });
  };

  // 툴팁은 같은 지점에서도 여러 번 열린다. 이 클로저는 데이터가 바뀔 때만 새로 만들어진다.
  let lastActiveKey = '';

  return {
    chart: {
      type: 'line',
      width: '100%',
      height: '100%',
      fontFamily: 'inherit',
      parentHeightOffset: 0,
      animations: { enabled: false },
      toolbar: { show: false },
      zoom: zoomable
        ? {
            enabled: true,
            type: 'x',
            // 툴바를 숨기면 기본값 'auto'가 휠 확대를 끈다. 되돌리기를 따로 주므로 켜 준다.
            allowMouseWheelZoom: true,
            // 두 손가락 확대는 세로 스크롤과 싸운다.
            pinch: false,
            // 축을 다시 잡으면 확대 구간에 따라 기준선이 화면 밖으로 나간다.
            autoScaleYaxis: false,
            // 확대된 뒤 ApexCharts가 되돌리기 컨트롤을 띄운다. Escape로도 풀린다.
            resetControl: true,
          }
        : { enabled: false },
      events: {
        /*
         * 드래그를 좌우 이동으로 돌린다. 확대는 휠이 맡고, 이동은 ApexCharts가 데이터
         * 경계에서 멈춰 준다. 툴바를 숨겨 두어 팬 버튼이 없으므로 여기서 켠다.
         */
        mounted: (chart) => {
          if (!zoomable) return;
          (
            chart as unknown as PanToggle
          ).ctx?.toolbar?.enableZoomPanFromToolbar?.('pan');
        },
        // 확대가 적용되기 전에 창을 손본다. 드래그·휠·툴바 모두 이 훅을 거친다.
        beforeZoom: ((
          _chart: unknown,
          options?: { xaxis: { min: number; max: number } },
        ) => ({
          xaxis: clampZoomWindow(
            lastIndex,
            options?.xaxis?.min ?? 0,
            options?.xaxis?.max ?? lastIndex,
          ),
        })) as unknown as BeforeZoom,
        // 확대는 zoomed로, 드래그 이동은 scrolled로 온다. 둘 다 보이는 구간이 바뀐 것이다.
        zoomed: (_chart, options) => reportWindow(options),
        scrolled: (_chart, options) => reportWindow(options),
      },
      // 축과 범례 자리를 비워 두지 않는다. 눈금은 숨기고 날짜는 컴포넌트가 적는다.
      sparkline: { enabled: true },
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
        type: 'vertical',
        // 음영 계산을 쓰지 않는다. 계열 색을 그대로 두고 아래로 갈수록 투명해진다.
        shadeIntensity: 0,
        inverseColors: false,
        opacityFrom: 0.7,
        opacityTo: 0.05,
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
      // 거래일 인덱스를 축으로 쓴다. 휴일은 건너뛰고 거래일은 같은 간격으로 놓인다.
      // 값→픽셀 변환은 계열에 x가 실려 있을 때만 이뤄지므로 구간 음영도 이 축을 따른다.
      type: 'numeric',
      // 축 범위를 데이터 폭으로 못 박는다. 확대한 채 조회 기간을 바꾸면 이전 확대 창이
      // 남을 수 있는데, 데이터가 바뀔 때 이 범위가 함께 넘어가면서 확대가 풀린다.
      // 확대 중에는 데이터가 그대로라 다시 그리기를 부르지 않으므로 확대를 방해하지 않는다.
      min: 0,
      max: lastIndex,
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
      crosshairs: {
        stroke: { color: resolveColor('var(--color-border-strong)'), width: 1 },
      },
      // 축 라벨은 가운데 정렬이라 양 끝 날짜가 잘린다. 날짜는 컴포넌트가 HTML로 적는다.
      labels: { show: false },
    },
    yaxis: {
      show: false,
      min: bottom,
      max: top,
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
      xaxis: [
        ...intervals.flatMap((interval, index) => {
          const snapped = snapInterval(dates, interval);
          if (!snapped) return [];
          const color = resolveColor(interval.color);
          const row = takeBadgeRow(badgeRows, snapped.from, badgeMinGap);
          return [
            {
              x: snapped.from,
              x2: snapped.to,
              fillColor: color,
              opacity: 0.09,
              borderColor: 'transparent',
              label: {
                text: String(index + 1),
                position: 'top',
                orientation: 'horizontal',
                textAnchor: 'start',
                borderWidth: 0,
                borderRadius: 11,
                offsetY: 14 + row * BADGE_ROW_HEIGHT,
                // 구간 색 위에 흰 숫자를 얹은 배지. 글자만 두면 옅은 구간 색이 읽히지 않는다.
                style: {
                  background: color,
                  color: resolveColor('var(--color-card)'),
                  fontSize: '13px',
                  fontWeight: 700,
                  // 좌우 여백은 배지 폭을 높이에 맞춰 원으로 보이게 하는 값이다.
                  padding: { left: 7, right: 7, top: 4, bottom: 4 },
                  cssClass: 'chart-interval-badge',
                },
              },
            },
          ];
        }),
        // 날짜 마커는 폭이 없는 세로 점선이다.
        ...dateMarkers.flatMap((marker) => {
          const index = dates.findIndex((date) => date >= marker.date);
          if (index === -1) return [];
          return [
            {
              x: index,
              strokeDashArray: 4,
              // 분기 리밸런싱이면 5년에 19개가 겹친다. 글자용 색을 쓰면 배경이 아니라
              // 그래프보다 먼저 보인다. 테두리 톤으로 낮춰 뒤로 물린다.
              borderColor: resolveColor('var(--color-border)'),
            },
          ];
        }),
      ],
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
        return `<div class="px-3 py-2 text-caption text-text-2"><p class="font-semibold text-text-1">${formatDate(point.date)}</p>${rows
          .map((row) => `<p>${row}</p>`)
          .join('')}</div>`;
      },
    },
  };
}
