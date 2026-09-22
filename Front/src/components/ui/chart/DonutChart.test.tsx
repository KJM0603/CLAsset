// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { chartProbe } from '@/test/chartProbe';
import DonutChart from './DonutChart';
import { assetChartColors, chartRestColor } from './chartColors';

afterEach(() => {
  cleanup();
  chartProbe.options = null;
});

const segments = [
  { label: '주식', value: 40, color: assetChartColors.STOCK },
  { label: '채권', value: 30, color: assetChartColors.BOND },
  { label: '현금', value: 0, color: assetChartColors.CASH },
];

/** 차트는 스텁으로 그려지므로 넘어간 옵션으로 확인한다. */
function drawn() {
  return {
    series: chartProbe.options?.series as number[],
    labels: chartProbe.options?.labels as string[],
    colors: chartProbe.options?.colors as string[],
  };
}

it('합이 부족하면 나머지 구간을 더해 그리고, 0인 항목은 그리지 않는다', () => {
  render(
    <DonutChart segments={segments} label="자산 배분 합계 70%">
      <span>70%</span>
    </DonutChart>,
  );

  const figure = screen.getByRole('img', { name: '자산 배분 합계 70%' });
  expect(figure.style.width).toBe('160px');
  expect(screen.getByText('70%')).toBeTruthy();
  // 주식·채권 + 나머지 = 3조각
  expect(drawn().series).toEqual([40, 30, 30]);
  expect(drawn().labels).toEqual(['주식', '채권', '나머지']);
  // 스타일이 없는 환경이라 토큰 문자열이 그대로 남는다.
  expect(drawn().colors.at(-1)).toBe(chartRestColor);
});

it('라벨이 없으면 장식으로 취급해 접근성 트리에서 숨긴다', () => {
  const { container } = render(<DonutChart segments={segments} size={96} />);

  expect(screen.queryByRole('img')).toBeNull();
  expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  expect(drawn().series).toHaveLength(3);
});

it('합이 가득 차면 나머지 구간 없이 그린다', () => {
  render(
    <DonutChart
      segments={[
        { label: '주식', value: 60, color: assetChartColors.STOCK },
        { label: '채권', value: 40, color: assetChartColors.BOND },
      ]}
      size={96}
      label="자산 배분 합계 100%"
    />,
  );

  expect(drawn().series).toEqual([60, 40]);
  expect(
    screen.getByRole('img', { name: '자산 배분 합계 100%' }).style.width,
  ).toBe('96px');
});

it('합계 기준이 100이 아니면 그 기준으로 나머지를 채운다', () => {
  // 금액으로 배분하는 화면은 total에 투자금을 그대로 넘긴다.
  render(
    <DonutChart
      segments={[{ label: '주식', value: 300, color: assetChartColors.STOCK }]}
      total={1000}
      label="자산 배분 합계 30%"
    />,
  );

  expect(drawn().series).toEqual([300, 700]);
});

it('두께를 가운데 구멍 비율로 바꿔 넘긴다', () => {
  render(<DonutChart segments={segments} size={160} thickness={32} />);

  // 지름 160에 두께 32면 구멍은 96 = 60%
  expect(chartProbe.options?.plotOptions?.pie?.donut?.size).toBe('60%');
});
