// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import RehearsalResultPage from './RehearsalResultPage';
import { getResultIssues } from '@/features/rehearsal/api';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import type { ExecutionResultResponse } from '@/features/rehearsal/types';

vi.mock('@/features/rehearsal/api');

const execution: ExecutionResultResponse = {
  portfolioId: 1,
  resultId: 1,
  portfolio: {
    totalAmount: 10_000_000,
    startDate: '2020-01-01',
    endDate: '2020-12-31',
    assets: [{ type: 'CASH', amount: 10_000_000 }],
  },
  result: {
    actualStartDate: '2020-01-02',
    actualEndDate: '2020-12-30',
    finalValue: 11_000_000,
    returnRate: 0.1,
    maxDrawdown: -0.2,
    endAssetRatios: [{ type: 'CASH', ratio: 1 }],
  },
  intervals: [],
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderPage(state: unknown = { execution }) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/rehearsal/result/1', state }]}>
      <Routes>
        <Route
          path="/rehearsal/result/:portfolioId"
          element={<RehearsalResultPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

it('수익 결과와 인과를 단정하지 않는 구간 이슈 카드를 표시한다', async () => {
  vi.mocked(getResultIssues).mockResolvedValue(mockResultIssues);
  renderPage();

  expect(screen.getByText('+10.00%')).toBeTruthy();
  expect(await screen.findByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  expect(screen.getByText(/원인을 단정하지 않아요/)).toBeTruthy();
  expect(screen.getByText(/13일 겹침/)).toBeTruthy();
  expect(getResultIssues).toHaveBeenCalledWith(1, expect.any(AbortSignal));

  const detail = screen.getByRole('link', {
    name: 'WHO의 코로나19 팬데믹 선언 상세 보기',
  });
  expect(detail.getAttribute('href')).toBe(
    '/rehearsal/result/1/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  );
});

it('이슈 데이터가 없으면 백테스트 결과는 유지하고 준비 중으로 표시한다', async () => {
  vi.mocked(getResultIssues).mockResolvedValue({
    ...mockResultIssues,
    issueDataVersion: null,
    dataStatus: 'NOT_AVAILABLE',
    coverage: {
      startDate: null,
      endDate: null,
      complete: false,
      note: '경제 이슈 데이터가 아직 준비되지 않았습니다.',
    },
    intervals: [],
  });
  renderPage();

  expect(screen.getByText('11,000,000원')).toBeTruthy();
  expect(
    await screen.findByText('경제 이슈 데이터를 준비하고 있어요.'),
  ).toBeTruthy();
});

it('직접 접근해 실행 결과가 없으면 다시 실행하도록 안내한다', () => {
  renderPage(null);
  expect(screen.getByText('확인할 리허설 결과가 없어요')).toBeTruthy();
});
