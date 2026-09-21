// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { buildValueChartOptions } from './valueChartOptions';

const points = [
  { date: '2020-01-02', value: 1_000_000 },
  { date: '2020-06-30', value: 1_100_000 },
  { date: '2020-12-30', value: 1_050_000 },
];

const base = {
  points,
  seriesLabel: '내 전략',
  formatValue: (value: number) => `${value}원`,
  formatDate: (date: string) => date.replaceAll('-', '.'),
};

function yRange(options: ReturnType<typeof buildValueChartOptions>) {
  return options.yaxis as { min: number; max: number };
}

function callTooltip(
  options: ReturnType<typeof buildValueChartOptions>,
  dataPointIndex: number,
) {
  const custom = options.tooltip?.custom as (arg: {
    dataPointIndex: number;
  }) => string;
  return custom({ dataPointIndex });
}

it('거래일 인덱스를 x로 실어 면으로 그린다', () => {
  // 인덱스를 실어야 구간 음영이 값→픽셀 변환을 타고, 거래일은 같은 간격으로 놓인다.
  const options = buildValueChartOptions(base);

  expect(options.xaxis?.type).toBe('numeric');
  expect(options.series).toEqual([
    {
      name: '내 전략',
      type: 'area',
      data: [
        [0, 1_000_000],
        [1, 1_100_000],
        [2, 1_050_000],
      ],
    },
  ]);
});

it('x축 범위를 데이터 폭으로 못 박는다', () => {
  // 확대한 채로 조회 기간을 바꿨을 때 이전 확대 창이 남지 않게 한다.
  const options = buildValueChartOptions(base);

  expect(options.xaxis?.min).toBe(0);
  expect(options.xaxis?.max).toBe(2);
});

it('기준선을 축 범위에 포함한다', () => {
  // 애노테이션은 축을 늘려 주지 않는다. 범위 밖이면 기준선이 그려지지 않는다.
  const options = buildValueChartOptions({ ...base, baseline: 900_000 });

  expect(yRange(options).min).toBeLessThanOrEqual(900_000);
  expect(yRange(options).max).toBeGreaterThanOrEqual(1_100_000);
  expect(options.annotations?.yaxis?.[0]?.y).toBe(900_000);
});

it('값이 모두 같아도 축이 한 점으로 무너지지 않는다', () => {
  const flat = [
    { date: '2020-01-02', value: 1_000_000 },
    { date: '2020-06-30', value: 1_000_000 },
  ];
  const options = buildValueChartOptions({ ...base, points: flat });

  expect(yRange(options).min).toBeLessThan(yRange(options).max);
});

it('점이 없어도 축이 숫자로 남는다', () => {
  // 축이 NaN이면 ApexCharts가 그리다 멈춘다.
  const options = buildValueChartOptions({ ...base, points: [] });

  expect(Number.isFinite(yRange(options).min)).toBe(true);
  expect(Number.isFinite(yRange(options).max)).toBe(true);
  expect(yRange(options).min).toBeLessThan(yRange(options).max);
});

it('비교 계열을 기준 계열의 날짜에 맞추고 빈 날짜는 앞값으로 채운다', () => {
  const options = buildValueChartOptions({
    ...base,
    overlay: {
      label: '위험중립형',
      // 가운데 날짜가 없다. 그대로 두면 12월 값이 6월 자리에 붙는다.
      points: [
        { date: '2020-01-02', value: 1_000_000 },
        { date: '2020-12-30', value: 1_020_000 },
      ],
    },
  });

  // 비교선이 아래에 깔리도록 먼저 넣는다.
  expect(options.series).toEqual([
    {
      name: '위험중립형',
      type: 'line',
      data: [
        [0, 1_000_000],
        // null을 남기면 그 뒤가 아예 그려지지 않아 앞값으로 채운다.
        [1, 1_000_000],
        [2, 1_020_000],
      ],
    },
    {
      name: '내 전략',
      type: 'area',
      data: [
        [0, 1_000_000],
        [1, 1_100_000],
        [2, 1_050_000],
      ],
    },
  ]);
  expect(options.stroke?.dashArray).toEqual([7, 0]);
});

it('구간은 거래일에 맞춰 번호와 함께 음영으로 그리고, 범위 밖 구간은 건너뛴다', () => {
  const options = buildValueChartOptions({
    ...base,
    intervals: [
      // 시작·종료가 거래일이 아니라도 안쪽 거래일로 맞춘다.
      {
        id: 'a',
        startDate: '2020-01-01',
        endDate: '2020-07-15',
        color: 'var(--color-primary)',
      },
      {
        id: 'b',
        startDate: '2020-12-30',
        endDate: '2020-12-31',
        color: 'var(--color-text-4)',
      },
      // 그래프 기간 뒤에 있는 구간
      {
        id: 'c',
        startDate: '2021-02-01',
        endDate: '2021-03-01',
        color: 'var(--color-border-strong)',
      },
    ],
  });

  const shades = options.annotations?.xaxis ?? [];
  expect(shades).toHaveLength(2);
  expect(shades[0]?.x).toBe(0);
  expect(shades[0]?.x2).toBe(1);
  expect(shades[0]?.label?.text).toBe('1');
  expect(shades[1]?.x).toBe(2);
  expect(shades[1]?.x2).toBe(2);
  expect(shades[1]?.label?.text).toBe('2');
});

it('축 라벨은 그리지 않는다', () => {
  // 축 라벨은 가운데 정렬이라 양 끝 날짜가 잘린다. 날짜는 컴포넌트가 HTML로 적는다.
  const options = buildValueChartOptions(base);

  expect(options.xaxis?.labels?.show).toBe(false);
  expect(options.yaxis).toMatchObject({ show: false });
});

it('툴팁에 날짜와 금액을 남기고 가리킨 지점을 알린다', () => {
  // 툴팁 내용이 스크린 리더 안내문으로도 읽히고, 키보드 이동을 알리는 유일한 경로다.
  const onActive = vi.fn();
  const options = buildValueChartOptions({
    ...base,
    onActive,
    overlay: {
      label: '위험중립형',
      points: [{ date: '2020-06-30', value: 1_020_000 }],
    },
  });

  const html = callTooltip(options, 1);

  expect(html).toContain('2020.06.30');
  expect(html).toContain('내 전략 1100000원');
  expect(html).toContain('위험중립형 1020000원');
  expect(onActive).toHaveBeenCalledWith({
    date: '2020-06-30',
    value: 1_100_000,
  });

  // 툴팁은 같은 지점에서도 여러 번 열린다.
  callTooltip(options, 1);
  expect(onActive).toHaveBeenCalledTimes(1);

  callTooltip(options, 2);
  expect(onActive).toHaveBeenCalledTimes(2);
});

it('확대를 켜면 휠은 켜고 손가락 확대와 축 재계산은 끈다', () => {
  const on = buildValueChartOptions({ ...base, zoomable: true });
  const off = buildValueChartOptions(base);

  expect(off.chart?.zoom).toEqual({ enabled: false });
  expect(on.chart?.zoom).toMatchObject({
    enabled: true,
    type: 'x',
    // 툴바를 숨기면 기본값 'auto'가 휠을 끈다.
    allowMouseWheelZoom: true,
    // 세로 스크롤을 지키려면 손가락 확대는 꺼야 한다.
    pinch: false,
    // 축을 다시 잡으면 기준선이 화면 밖으로 나간다.
    autoScaleYaxis: false,
    resetControl: true,
  });
});

it('확대 구간을 인덱스로 알리고 전체로 돌아오면 null을 알린다', () => {
  const onZoom = vi.fn();
  const options = buildValueChartOptions({ ...base, zoomable: true, onZoom });
  const zoomed = options.chart?.events?.zoomed as (
    chart: unknown,
    opts: { xaxis: { min: number; max: number } },
  ) => void;

  zoomed(null, { xaxis: { min: 0.7, max: 1.4 } });
  expect(onZoom).toHaveBeenLastCalledWith({ from: 1, to: 2 });

  // 한 점까지 좁혀도 최소 한 칸은 남긴다.
  zoomed(null, { xaxis: { min: 1, max: 1 } });
  expect(onZoom).toHaveBeenLastCalledWith({ from: 1, to: 2 });

  // 되돌리기도 같은 이벤트로 온다.
  zoomed(null, { xaxis: { min: 0, max: 2 } });
  expect(onZoom).toHaveBeenLastCalledWith(null);
});

it('날짜 마커를 세로 점선으로 그리고 범위 밖은 건너뛴다', () => {
  const options = buildValueChartOptions({
    ...base,
    dateMarkers: [
      { date: '2020-06-30' },
      // 거래일이 아니면 다음 거래일로 맞춘다.
      { date: '2020-05-01' },
      // 기간 뒤는 그리지 않는다.
      { date: '2021-01-01' },
    ],
  });

  // 구간 음영은 x2가 있고 마커는 없다.
  const lines = (options.annotations?.xaxis ?? []).filter(
    (item) => item.x2 === undefined,
  );
  expect(lines).toHaveLength(2);
  expect(lines.map((item) => item.x)).toEqual([1, 1]);
  expect(lines[0]?.strokeDashArray).toBe(4);
});
