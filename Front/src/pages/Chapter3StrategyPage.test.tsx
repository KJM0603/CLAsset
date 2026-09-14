// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import Chapter3StrategyPage from './Chapter3StrategyPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  markChapterCompleted,
  readCompletedChapters,
} from '@/features/learning/completion';
import { getRehearsalAssets, runBacktest } from '@/features/rehearsal/api';
import type { ExecutionResultResponse } from '@/features/rehearsal/types';

vi.mock('@/features/rehearsal/api');

const execution = { portfolioId: 7 } as ExecutionResultResponse;

beforeEach(() => {
  window.localStorage.setItem(
    'classet.auth',
    JSON.stringify({
      userId: 1,
      nickname: '테스트 사용자',
      accessToken: 'test-token',
    }),
  );
  vi.stubGlobal('scrollTo', vi.fn());
  vi.mocked(getRehearsalAssets).mockImplementation((type) =>
    Promise.resolve(
      type === 'ETF'
        ? [{ code: '069500', name: 'KODEX 200' }]
        : [{ code: '005930', name: '삼성전자' }],
    ),
  );
  vi.mocked(runBacktest).mockResolvedValue(execution);
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function Destination() {
  const location = useLocation();
  return <output aria-label="현재 주소">{location.pathname}</output>;
}

function setup() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/learning/chapters/3']}>
        <Routes>
          <Route
            path="/learning/chapters/3"
            element={<Chapter3StrategyPage />}
          />
          <Route path="/home" element={<Destination />} />
          <Route
            path="/learning/chapters/3/result/:portfolioId"
            element={<Destination />}
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

const runButton = () =>
  screen.getByRole('button', {
    name: '이 전략으로 실행하기',
  }) as HTMLButtonElement;

async function pickEtf(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => {
    expect(
      (screen.getByRole('button', { name: '＋ ETF 추가' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
  await user.click(screen.getByRole('button', { name: '＋ ETF 추가' }));
  await user.click(screen.getByRole('checkbox', { name: /KODEX 200/ }));
  await user.click(screen.getByRole('button', { name: '선택 완료' }));
}

describe('Chapter 3 전략 확정', () => {
  it('Chapter 2를 수료하지 않으면 홈으로 보낸다', () => {
    setup();

    expect(screen.getByLabelText('현재 주소').textContent).toBe('/home');
  });

  it('기준 시각을 시작일로 종목을 조회한다', async () => {
    markChapterCompleted(1, 1);
    markChapterCompleted(1, 2);
    setup();

    await waitFor(() => {
      expect(getRehearsalAssets).toHaveBeenCalledWith(
        'ETF',
        '2020-02-17',
        expect.anything(),
      );
    });
    expect(getRehearsalAssets).toHaveBeenCalledWith(
      'STOCK',
      '2020-02-17',
      expect.anything(),
    );
  });

  it('합계가 맞아도 금액이 0인 종목이 있으면 확정을 막는다', async () => {
    markChapterCompleted(1, 1);
    markChapterCompleted(1, 2);
    const user = userEvent.setup();
    setup();

    expect(runButton().disabled).toBe(true);

    await pickEtf(user);
    await user.clear(screen.getByLabelText('채권 투자금'));
    await user.type(screen.getByLabelText('채권 투자금'), '1000');

    expect(
      screen.getByText(
        '금액이 0만원인 종목이 있어요. 금액을 넣거나 종목을 삭제해 주세요',
      ),
    ).toBeTruthy();
    expect(runButton().disabled).toBe(true);
  });

  it('고정 투자금과 학습용 평가 기간으로 백테스트를 실행한다', async () => {
    markChapterCompleted(1, 1);
    markChapterCompleted(1, 2);
    const user = userEvent.setup();
    setup();

    await pickEtf(user);
    await user.clear(screen.getByLabelText('KODEX 200 투자금'));
    await user.type(screen.getByLabelText('KODEX 200 투자금'), '1000');

    await waitFor(() => {
      expect(runButton().disabled).toBe(false);
    });
    await user.click(runButton());

    expect(runBacktest).toHaveBeenCalledWith({
      totalAmount: 10_000_000,
      startDate: '2020-02-17',
      endDate: '2025-12-31',
      etf: [{ code: '069500', amount: 10_000_000 }],
      stocks: [],
      bondAmount: 0,
      goldAmount: 0,
      cashAmount: 0,
    });
    await waitFor(() => {
      expect(screen.getByLabelText('현재 주소').textContent).toBe(
        '/learning/chapters/3/result/7',
      );
    });
    expect(readCompletedChapters(1)).toEqual([1, 2, 3]);
  });

  it('실행이 실패하면 Chapter 3을 수료로 기록하지 않는다', async () => {
    markChapterCompleted(1, 1);
    markChapterCompleted(1, 2);
    vi.mocked(runBacktest).mockRejectedValue(new Error('실행 실패'));
    const user = userEvent.setup();
    setup();

    await pickEtf(user);
    await user.clear(screen.getByLabelText('KODEX 200 투자금'));
    await user.type(screen.getByLabelText('KODEX 200 투자금'), '1000');
    await waitFor(() => {
      expect(runButton().disabled).toBe(false);
    });
    await user.click(runButton());

    expect(await screen.findByText('전략을 실행하지 못했어요')).toBeTruthy();
    expect(readCompletedChapters(1)).toEqual([1, 2]);
  });
});
