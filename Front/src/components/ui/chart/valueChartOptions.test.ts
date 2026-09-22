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

it('구간 번호를 배지로 그리고, 가까이 붙은 배지는 아래 단으로 내린다', () => {
  // 배지가 겹치는지 보려면 거래일이 넉넉해야 한다.
  const month = Array.from({ length: 30 }, (_, index) => ({
    date: `2020-01-${String(index + 1).padStart(2, '0')}`,
    value: 1_000_000 + index * 1_000,
  }));
  const interval = (id: string, start: string, end: string) => ({
    id,
    startDate: `2020-01-${start}`,
    endDate: `2020-01-${end}`,
    color: 'var(--color-primary)',
  });
  const options = buildValueChartOptions({
    ...base,
    points: month,
    intervals: [
      interval('a', '02', '08'),
      // 첫 구간과 하루 차이라 같은 단에 두면 배지가 겹친다.
      interval('b', '03', '09'),
      interval('c', '20', '28'),
    ],
  });

  const shades = options.annotations?.xaxis ?? [];
  const label = shades[0]?.label;
  expect(label?.style?.background).toBe('var(--color-primary)');
  expect(label?.style?.fontSize).toBe('13px');
  expect(label?.borderRadius).toBe(11);

  // 붙어 있는 두 번째만 한 단 내려가고, 멀리 떨어진 세 번째는 첫 단으로 돌아온다.
  expect(shades.map((shade) => shade.label?.offsetY)).toEqual([14, 36, 14]);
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

it('확대를 켜면 드래그를 좌우 이동으로 돌린다', () => {
  const enablePan = vi.fn();
  const chart = { ctx: { toolbar: { enableZoomPanFromToolbar: enablePan } } };
  const mountedOf = (options: ReturnType<typeof buildValueChartOptions>) =>
    options.chart?.events?.mounted as (chart: unknown) => void;

  mountedOf(buildValueChartOptions({ ...base, zoomable: true }))(chart);
  expect(enablePan).toHaveBeenCalledWith('pan');

  // 확대를 끈 차트는 이동도 켜지 않는다.
  enablePan.mockClear();
  mountedOf(buildValueChartOptions(base))(chart);
  expect(enablePan).not.toHaveBeenCalled();

  // 툴바 모양이 바뀌어도 터지지 않는다.
  expect(() =>
    mountedOf(buildValueChartOptions({ ...base, zoomable: true }))({}),
  ).not.toThrow();
});

it('하한보다 깊은 확대를 막고 데이터 밖으로도 나가지 않는다', () => {
  // 하한을 재려면 기간이 하한보다 길어야 한다.
  const month = Array.from({ length: 30 }, (_, index) => ({
    date: `2020-01-${String(index + 1).padStart(2, '0')}`,
    value: 1_000_000 + index * 1_000,
  }));
  const options = buildValueChartOptions({
    ...base,
    points: month,
    zoomable: true,
  });
  const beforeZoom = options.chart?.events?.beforeZoom as unknown as (
    chart: unknown,
    opts: { xaxis: { min: number; max: number } },
  ) => { xaxis: { min: number; max: number } };

  // 하한보다 깊게 들어가려 해도 한 주치는 남기고, 요청한 구간의 가운데를 지킨다.
  // 한쪽 끝에 붙여 넓히면 하한에서 더 확대할 때마다 창이 옆으로 밀린다.
  expect(beforeZoom(null, { xaxis: { min: 10, max: 11 } }).xaxis).toEqual({
    min: 8,
    max: 13,
  });
  // 데이터 밖으로 나간 창은 폭을 지킨 채 안으로 당긴다.
  expect(beforeZoom(null, { xaxis: { min: 40, max: 50 } }).xaxis).toEqual({
    min: 19,
    max: 29,
  });
  // 하한을 넘는 창은 소수점까지 그대로 둔다. 반올림하면 휠로 조금씩 축소할 때 창이 묶인다.
  const kept = beforeZoom(null, { xaxis: { min: 5.6, max: 18.9 } }).xaxis;
  expect(kept.min).toBeCloseTo(5.6);
  expect(kept.max).toBeCloseTo(18.9);
});

it('기간이 하한보다 짧으면 전체 기간이 하한이 된다', () => {
  // base는 점이 셋뿐이라 어떻게 확대해도 전체가 보인다.
  const options = buildValueChartOptions({ ...base, zoomable: true });
  const beforeZoom = options.chart?.events?.beforeZoom as unknown as (
    chart: unknown,
    opts: { xaxis: { min: number; max: number } },
  ) => { xaxis: { min: number; max: number } };

  expect(beforeZoom(null, { xaxis: { min: 1.4, max: 1.6 } }).xaxis).toEqual({
    min: 0,
    max: 2,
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

  // 드래그로 움직이면 zoomed가 아니라 scrolled로 온다. 날짜 행이 따라가야 한다.
  const scrolled = options.chart?.events?.scrolled as (
    chart: unknown,
    opts: { xaxis: { min: number; max: number } },
  ) => void;
  scrolled(null, { xaxis: { min: 1, max: 2 } });
  expect(onZoom).toHaveBeenLastCalledWith({ from: 1, to: 2 });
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
