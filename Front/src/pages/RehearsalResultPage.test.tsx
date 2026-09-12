// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import RehearsalResultPage from './RehearsalResultPage';
import {
  getResultGraph,
  getResultIssues,
  loadRehearsalResult,
} from '@/features/rehearsal/api';
import {
  mockExecutionResult,
  mockResultGraph,
  mockResultIssues,
} from '@/mocks/handlers/rehearsal';

vi.mock('@/features/rehearsal/api');

beforeEach(() => {
  vi.mocked(loadRehearsalResult).mockResolvedValue(mockExecutionResult);
  vi.mocked(getResultGraph).mockResolvedValue(mockResultGraph);
  vi.mocked(getResultIssues).mockResolvedValue(mockResultIssues);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function ResultRoutes() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => void navigate('/rehearsal/result/1')}>ID 1</button>
      <button onClick={() => void navigate('/rehearsal/result/2')}>ID 2</button>
      <Routes>
        <Route
          path="/rehearsal/result/:portfolioId"
          element={<RehearsalResultPage />}
        />
      </Routes>
    </>
  );
}

function renderPage(path = '/rehearsal/result/1') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ResultRoutes />
    </MemoryRouter>,
  );
}

it('URL 직접 접근에서도 결과, 그래프, 자산 비중과 이슈를 복원한다', async () => {
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(screen.getByText('+10.0%')).toBeTruthy();
  expect(screen.getAllByText('−20.0%').length).toBeGreaterThan(0);
  const chart = await screen.findByRole('img', {
    name: /일별 평가금액 그래프/,
  });
  expect(chart.classList.contains('touch-pan-y')).toBe(true);
  expect(chart.querySelector('rect')?.getAttribute('fill')).toBe(
    'var(--color-primary)',
  );
  expect(screen.getByText('시작 자산 비중')).toBeTruthy();
  expect(screen.getByText('최종 자산 비중')).toBeTruthy();
  expect(screen.getByText('20거래일 최대 하락')).toBeTruthy();
  expect(await screen.findByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  expect(screen.getByText(/원인을 단정하지 않아요/)).toBeTruthy();

  expect(loadRehearsalResult).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  expect(getResultGraph).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  expect(getResultIssues).toHaveBeenCalledWith(1, expect.any(AbortSignal));

  const detail = screen.getByRole('link', {
    name: 'WHO의 코로나19 팬데믹 선언 상세 보기',
  });
  expect(detail.getAttribute('href')).toBe(
    '/rehearsal/result/1/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  );
});

it('그래프 조회만 실패하면 핵심 지표를 유지하고 그래프만 재시도한다', async () => {
  vi.mocked(getResultGraph)
    .mockRejectedValueOnce(new Error('그래프 연결 실패'))
    .mockResolvedValueOnce(mockResultGraph);
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(await screen.findByText('그래프를 불러오지 못했어요')).toBeTruthy();
  await userEvent.click(
    screen.getByRole('button', { name: '그래프 다시 불러오기' }),
  );
  expect(
    await screen.findByRole('img', { name: /일별 평가금액 그래프/ }),
  ).toBeTruthy();
  expect(getResultGraph).toHaveBeenCalledTimes(2);
  expect(loadRehearsalResult).toHaveBeenCalledTimes(1);
});

it('이슈 데이터가 없어도 핵심 결과와 그래프를 유지한다', async () => {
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

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(
    await screen.findByRole('img', { name: /일별 평가금액 그래프/ }),
  ).toBeTruthy();
  expect(
    await screen.findByText('경제 이슈 데이터를 준비하고 있어요.'),
  ).toBeTruthy();
});

it('결과 조회 실패 시 재시도하고 복원한다', async () => {
  vi.mocked(loadRehearsalResult)
    .mockRejectedValueOnce(new Error('결과 연결 실패'))
    .mockResolvedValueOnce(mockExecutionResult);
  renderPage();

  expect(
    await screen.findByText('리허설 결과를 불러오지 못했어요'),
  ).toBeTruthy();
  await userEvent.click(
    screen.getByRole('button', { name: '결과 다시 불러오기' }),
  );
  expect((await screen.findAllByText('1,100만원')).length).toBeGreaterThan(0);
  expect(loadRehearsalResult).toHaveBeenCalledTimes(2);
});

it('없는 결과와 잘못된 URL은 설정 화면으로 안내한다', async () => {
  vi.mocked(loadRehearsalResult).mockRejectedValue(
    new ApiError({
      status: 404,
      code: 'RESULT_NOT_FOUND',
      message: '결과를 찾을 수 없습니다.',
    }),
  );
  renderPage();
  expect(
    await screen.findByText('저장된 리허설 결과를 찾지 못했어요'),
  ).toBeTruthy();
  cleanup();
  vi.clearAllMocks();

  renderPage('/rehearsal/result/not-a-number');
  expect(screen.getByText('확인할 리허설 결과가 없어요')).toBeTruthy();
  await waitFor(() => expect(loadRehearsalResult).not.toHaveBeenCalled());
});

it('주요 구간이 없으면 빈 상태를 표시한다', async () => {
  vi.mocked(loadRehearsalResult).mockResolvedValue({
    ...mockExecutionResult,
    intervals: [],
  });
  renderPage();
  expect(
    await screen.findByText('표시할 주요 변동 구간이 없어요.'),
  ).toBeTruthy();
});

it('portfolioId가 바뀌면 이전 결과를 지우고 새 결과만 조회한다', async () => {
  const secondExecution = {
    ...mockExecutionResult,
    portfolioId: 2,
    resultId: 2,
    result: {
      ...mockExecutionResult.result,
      finalValue: 12_000_000,
      returnRate: 0.2,
    },
  };
  vi.mocked(loadRehearsalResult).mockImplementation((portfolioId) =>
    Promise.resolve(portfolioId === 1 ? mockExecutionResult : secondExecution),
  );
  vi.mocked(getResultGraph).mockImplementation((portfolioId) =>
    Promise.resolve(
      portfolioId === 1
        ? mockResultGraph
        : {
            ...mockResultGraph,
            portfolioId: 2,
            resultId: 2,
            points: mockResultGraph.points.map((point, index, points) =>
              index === points.length - 1
                ? { ...point, value: 12_000_000 }
                : point,
            ),
          },
    ),
  );
  vi.mocked(getResultIssues).mockImplementation((portfolioId) =>
    Promise.resolve({
      ...mockResultIssues,
      portfolioId,
      resultId: portfolioId,
    }),
  );
  renderPage();
  expect(await screen.findByText('1,100만원')).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'ID 2' }));

  expect((await screen.findAllByText('1,200만원')).length).toBeGreaterThan(0);
  expect(getResultGraph).toHaveBeenCalledTimes(2);
  expect(getResultIssues).toHaveBeenCalledTimes(2);
});

it('이전 URL의 조회 오류를 정상 portfolioId로 가져가지 않는다', async () => {
  vi.mocked(loadRehearsalResult).mockImplementation((portfolioId) =>
    portfolioId === 2
      ? Promise.reject(
          new ApiError({
            status: 404,
            code: 'RESULT_NOT_FOUND',
            message: '결과를 찾을 수 없습니다.',
          }),
        )
      : Promise.resolve(mockExecutionResult),
  );
  renderPage('/rehearsal/result/2');
  expect(
    await screen.findByText('저장된 리허설 결과를 찾지 못했어요'),
  ).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'ID 1' }));

  expect((await screen.findAllByText('1,100만원')).length).toBeGreaterThan(0);
  expect(screen.queryByText('저장된 리허설 결과를 찾지 못했어요')).toBeNull();
});
