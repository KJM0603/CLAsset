// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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

  const figure = screen.getByRole('figure', { name: '일별 평가금액 그래프' });
  // 크기는 CSS 비율로만 정한다. 인라인 높이가 없어야 폭에 비례해 줄어든다.
  expect(figure.style.height).toBe('');
  expect(figure.classList.contains('aspect-[760/288]')).toBe(true);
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

it('구간은 거래일에 맞춰 번호와 함께 음영으로 그리고, 범위 밖 구간은 건너뛴다', () => {
  const { container } = render(
    <ValueLineChart
      points={points}
      intervals={[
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
      ]}
      label="구간 그래프"
    />,
  );

  const areas = container.querySelectorAll('.recharts-reference-area');
  expect(areas.length).toBe(2);
  // Recharts의 Rectangle은 rect가 아니라 path로 그린다.
  expect(areas[0]!.querySelector('path')?.getAttribute('fill')).toBe(
    'var(--color-primary)',
  );
  expect(screen.getByText('1')).toBeTruthy();
  expect(screen.getByText('2')).toBeTruthy();
  expect(screen.queryByText('3')).toBeNull();
});

it('방향키로 가리킨 지점을 값으로만 알리고 같은 지점을 반복 알리지 않는다', async () => {
  const onActiveChange = vi.fn();
  const { container, rerender } = render(
    <ValueLineChart
      points={points}
      onActiveChange={onActiveChange}
      label="활성 지점 그래프"
    />,
  );
  const svg = container.querySelector('svg')!;

  // 첫 방향키는 마지막 점을 활성화하고, 다음 방향키부터 한 칸씩 이동한다.
  fireEvent.keyDown(svg, { key: 'ArrowLeft' });
  fireEvent.keyDown(svg, { key: 'ArrowLeft' });
  await waitFor(() =>
    expect(onActiveChange).toHaveBeenLastCalledWith({
      date: '2020-06-30',
      value: 1_100_000,
    }),
  );

  // 부모가 다시 렌더링해도 같은 지점이면 다시 알리지 않는다.
  const calls = onActiveChange.mock.calls.length;
  rerender(
    <ValueLineChart
      points={points}
      onActiveChange={onActiveChange}
      label="활성 지점 그래프"
    />,
  );
  expect(onActiveChange.mock.calls.length).toBe(calls);
});
