// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { chartProbe } from '@/test/chartProbe';
import ResultValueChart from './ResultValueChart';
import type { ResultGraphResponse } from './types';

afterEach(() => {
  cleanup();
  chartProbe.options = null;
});

/** 2013~2020년 분기마다 한 점, 마지막은 종료일. 연수별 차이를 볼 수 있는 최소 데이터다. */
const points = (() => {
  const made: Array<{ date: string; value: number }> = [];
  for (let year = 2013; year <= 2020; year += 1) {
    for (const monthDay of ['01-02', '04-03', '07-03', '10-02']) {
      made.push({ date: `${year}-${monthDay}`, value: 10_000_000 });
    }
  }
  made.push({ date: '2020-12-30', value: 11_000_000 });
  return made;
})();

const graph: ResultGraphResponse = {
  portfolioId: 1,
  resultId: 1,
  currency: 'KRW',
  actualStartDate: '2013-01-02',
  actualEndDate: '2020-12-30',
  points,
};

/** 차트는 테스트에서 스텁으로 그려진다. 넘어간 계열 길이로 조회 기간을 확인한다. */
function drawnPoints() {
  const series = chartProbe.options?.series as Array<{ data: unknown[] }>;
  return series[0]!.data.length;
}

it('조회 기간 버튼이 종료일에서 해당 연수만큼만 남긴다', async () => {
  render(
    <ResultValueChart
      graph={graph}
      intervals={[]}
      initialAmount={10_000_000}
    />,
  );

  expect(drawnPoints()).toBe(33);

  await userEvent.click(screen.getByRole('button', { name: '5년' }));
  // 2016~2020년 분기 20개 + 종료일
  expect(drawnPoints()).toBe(21);
  expect(screen.getByText('2016.01.02')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: '3년' }));
  expect(drawnPoints()).toBe(13);

  await userEvent.click(screen.getByRole('button', { name: '1년' }));
  expect(drawnPoints()).toBe(5);

  await userEvent.click(screen.getByRole('button', { name: '전체' }));
  expect(drawnPoints()).toBe(33);
  expect(screen.getByText('2013.01.02')).toBeTruthy();
});

it('고른 기간만 눌린 상태로 둔다', async () => {
  render(
    <ResultValueChart
      graph={graph}
      intervals={[]}
      initialAmount={10_000_000}
    />,
  );

  await userEvent.click(screen.getByRole('button', { name: '5년' }));

  const pressed = ['전체', '1년', '3년', '5년'].filter(
    (label) =>
      screen
        .getByRole('button', { name: label })
        .getAttribute('aria-pressed') === 'true',
  );
  expect(pressed).toEqual(['5년']);
});
