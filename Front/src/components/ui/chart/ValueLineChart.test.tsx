// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { chartProbe } from '@/test/chartProbe';
import ValueLineChart from './ValueLineChart';

afterEach(() => {
  cleanup();
  chartProbe.options = null;
});

const points = [
  { date: '2020-01-02', value: 1_000_000 },
  { date: '2020-06-30', value: 1_100_000 },
  { date: '2020-12-30', value: 1_050_000 },
];

/** 차트는 스텁으로 그려지므로 넘어간 옵션으로 확인한다. */
function tooltip() {
  return chartProbe.options?.tooltip?.custom as (arg: {
    dataPointIndex: number;
  }) => string;
}

it('크기를 CSS 비율로만 정하고 이름표를 남긴다', () => {
  render(
    <ValueLineChart
      points={points}
      baseline={1_000_000}
      label="일별 평가금액 그래프"
    />,
  );

  const figure = screen.getByRole('figure', { name: '일별 평가금액 그래프' });
  // 인라인 높이가 없어야 폭에 비례해 줄어든다.
  expect(figure.style.height).toBe('');
  expect(figure.classList.contains('aspect-[760/288]')).toBe(true);
  expect(chartProbe.options?.series).toHaveLength(1);
  // 축 라벨은 끄고 양 끝 날짜는 여기서 적는다.
  expect(screen.getByText('2020.01.02')).toBeTruthy();
  expect(screen.getByText('2020.12.30')).toBeTruthy();
});

it('비교 계열을 넘기면 같은 축에 계열을 하나 더 그린다', () => {
  render(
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

  expect(chartProbe.options?.series).toHaveLength(2);
});

it('가리킨 지점을 부모에게 알린다', () => {
  const onActiveChange = vi.fn();
  render(
    <ValueLineChart
      points={points}
      onActiveChange={onActiveChange}
      label="활성 지점 그래프"
    />,
  );

  tooltip()({ dataPointIndex: 1 });

  expect(onActiveChange).toHaveBeenCalledWith({
    date: '2020-06-30',
    value: 1_100_000,
  });
});
