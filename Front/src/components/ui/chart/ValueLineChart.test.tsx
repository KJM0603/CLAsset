// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ValueLineChart from './ValueLineChart';

afterEach(cleanup);

const points = [
  { date: '2020-01-02', value: 1_000_000 },
  { date: '2020-06-30', value: 1_100_000 },
  { date: '2020-12-30', value: 1_050_000 },
];

it('선·기준선·양 끝 날짜를 그린다', () => {
  const { container } = render(
    <ValueLineChart
      points={points}
      baseline={1_000_000}
      label="일별 평가금액 그래프"
    />,
  );

  expect(
    screen.getByRole('figure', { name: '일별 평가금액 그래프' }),
  ).toBeTruthy();
  expect(container.querySelectorAll('.recharts-line').length).toBe(1);
  expect(container.querySelector('.recharts-reference-line')).toBeTruthy();
  expect(screen.getByText('2020.01.02')).toBeTruthy();
  expect(screen.getByText('2020.12.30')).toBeTruthy();
});

it('비교 계열을 넘기면 같은 축에 선을 하나 더 그린다', () => {
  const { container } = render(
    <ValueLineChart
      points={points}
      overlay={{
        label: '위험중립형',
        points: [
          { date: '2020-01-02', value: 1_000_000 },
          { date: '2020-12-30', value: 1_020_000 },
        ],
      }}
      label="비교 그래프"
    />,
  );

  expect(container.querySelectorAll('.recharts-line').length).toBe(2);
});
