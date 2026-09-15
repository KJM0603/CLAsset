// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import DonutChart from './DonutChart';
import { assetChartColors } from './chartColors';

afterEach(cleanup);

const segments = [
  { label: '주식', value: 40, color: assetChartColors.STOCK },
  { label: '채권', value: 30, color: assetChartColors.BOND },
  { label: '현금', value: 0, color: assetChartColors.CASH },
];

it('합이 부족하면 나머지 구간을 더해 그리고, 0인 항목은 그리지 않는다', () => {
  const { container } = render(
    <DonutChart segments={segments} label="자산 배분 합계 70%">
      <span>70%</span>
    </DonutChart>,
  );

  const figure = screen.getByRole('img', { name: '자산 배분 합계 70%' });
  expect(figure.style.width).toBe('160px');
  expect(screen.getByText('70%')).toBeTruthy();
  // 주식·채권 + 나머지 = 3조각
  expect(container.querySelectorAll('.recharts-pie-sector').length).toBe(3);
});

it('라벨이 없으면 장식으로 취급해 접근성 트리에서 숨긴다', () => {
  const { container } = render(<DonutChart segments={segments} size={96} />);

  expect(screen.queryByRole('img')).toBeNull();
  expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelectorAll('.recharts-pie-sector').length).toBe(3);
});

it('합이 가득 차면 나머지 구간 없이 그린다', () => {
  const { container } = render(
    <DonutChart
      segments={[
        { label: '주식', value: 60, color: assetChartColors.STOCK },
        { label: '채권', value: 40, color: assetChartColors.BOND },
      ]}
      size={96}
      label="자산 배분 합계 100%"
    />,
  );

  expect(container.querySelectorAll('.recharts-pie-sector').length).toBe(2);
  expect(
    screen.getByRole('img', { name: '자산 배분 합계 100%' }).style.width,
  ).toBe('96px');
});
