// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import Chapter3ResultPage from './Chapter3ResultPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { mockChapter3Backtest } from '@/mocks/data/chapter3';
import { learningStatusOf } from '@/mocks/handlers/learning';

vi.mock('@/features/learning/api');

const RESULT_KEY = 'chapter3:SCENARIO_01:backtest-result';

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
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2, 3]));
  window.sessionStorage.setItem(
    RESULT_KEY,
    JSON.stringify(mockChapter3Backtest),
  );
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function renderPage() {
  render(
    <AuthProvider>
      <LearningStatusProvider>
        <MemoryRouter
          initialEntries={['/learning/chapter3/SCENARIO_01/result']}
        >
          <Routes>
            <Route
              path="/learning/chapter3/:scenarioId/result"
              element={<Chapter3ResultPage />}
            />
            <Route
              path="/learning/chapters/3"
              element={<p>전략 확정 화면</p>}
            />
            <Route path="/home" element={<p>홈 화면</p>} />
          </Routes>
        </MemoryRouter>
      </LearningStatusProvider>
    </AuthProvider>,
  );
}

it('탭에 남은 실행 응답으로 결과와 비교 4개를 보여준다', async () => {
  renderPage();

  expect(
    await screen.findByRole('heading', {
      name: '당시 정보만 보고 정한 전략은 이렇게 움직였어요',
    }),
  ).toBeTruthy();
  expect(screen.getByText('895만원')).toBeTruthy();
  expect(screen.getByText('−10.5%')).toBeTruthy();
  expect(screen.getByText('−12.4%')).toBeTruthy();
  expect(screen.getByText(/2020\.02\.19 – 2020\.03\.23 \(고정\)/)).toBeTruthy();
  expect(
    screen.getByRole('figure', { name: /일별 평가금액 그래프/ }),
  ).toBeTruthy();

  for (const name of ['안정추구형', '위험중립형', '적극투자형', '공격투자형']) {
    expect(screen.getByRole('heading', { name })).toBeTruthy();
  }
  expect(
    screen.getByText('주식 10% · 채권 50% · 금 10% · 현금 30%'),
  ).toBeTruthy();
});

it('저장하지 않는 결과라 구간·이슈·보관함은 보여주지 않는다', async () => {
  renderPage();
  await screen.findByText('895만원');

  expect(screen.queryByText('주요 변동 구간')).toBeNull();
  expect(screen.queryByRole('button', { name: /저장/ })).toBeNull();
  expect(screen.getByText(/보관함에 저장되지 않아요/)).toBeTruthy();
});

it('새로고침으로 결과를 잃으면 전략 확정 화면으로 되돌린다', async () => {
  window.sessionStorage.clear();
  renderPage();

  expect(await screen.findByText('전략 확정 화면')).toBeTruthy();
});

it('망가진 결과가 남아 있어도 화면을 깨뜨리지 않는다', async () => {
  window.sessionStorage.setItem(RESULT_KEY, '{"scenario":{}}');
  renderPage();

  expect(await screen.findByText('전략 확정 화면')).toBeTruthy();
});

it('도착하면 전 과정 수료 팝업을 열고 닫을 수 있다', async () => {
  renderPage();
  await screen.findByText('895만원');

  const dialog = await screen.findByRole('dialog');
  expect(dialog.textContent).toContain('여왕개미가 되었습니다!');
  expect(dialog.textContent).toContain('주식 30 · 채권 40 · 금 10 · 현금 20');

  await userEvent.click(screen.getByRole('button', { name: '수료 팝업 닫기' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('Chapter 3을 수료하지 않았으면 홈으로 보낸다', async () => {
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
  renderPage();

  expect(await screen.findByText('홈 화면')).toBeTruthy();
});
