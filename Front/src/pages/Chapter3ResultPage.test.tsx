// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import Chapter3ResultPage from './Chapter3ResultPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { completeChapter, getLearningStatus } from '@/features/learning/api';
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
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 3,
    completed: true,
  });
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
  // 비교 배분은 도넛과 자산별 비중 목록으로 읽는다.
  const conservative = screen
    .getByRole('heading', { name: '안정추구형' })
    .closest('li')!;
  expect(
    within(conservative).getByRole('img', { name: '안정추구형 자산 배분' }),
  ).toBeTruthy();
  expect(within(conservative).getByText('50%')).toBeTruthy();
});

it('저장하지 않는 결과라 구간·이슈·보관함은 보여주지 않는다', async () => {
  renderPage();
  await screen.findByText('895만원');

  expect(screen.queryByText('주요 변동 구간')).toBeNull();
  expect(screen.queryByRole('button', { name: /저장/ })).toBeNull();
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

it('처음 수료할 때는 수료 버튼을 누른 뒤에만 전 과정 수료 팝업을 연다', async () => {
  // 수료 전에는 2장까지, 수료 뒤 다시 읽을 때는 3장까지 수료한 상태가 된다.
  vi.mocked(getLearningStatus)
    .mockResolvedValueOnce(learningStatusOf([1, 2]))
    .mockResolvedValue(learningStatusOf([1, 2, 3]));
  renderPage();
  await screen.findByText('895만원');

  // 도착만으로는 결과를 가리지 않는다.
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    screen.queryByRole('link', { name: '전략 실험실로 이동하기' }),
  ).toBeNull();

  await userEvent.click(
    screen.getByRole('button', { name: 'Chapter 3 수료하기' }),
  );

  expect(completeChapter).toHaveBeenCalledWith(3);
  const dialog = await screen.findByRole('dialog');
  expect(dialog.textContent).toContain('여왕개미가 되었습니다!');
  expect(dialog.textContent).toContain('주식 30 · 채권 40 · 금 10 · 현금 20');

  await userEvent.click(screen.getByRole('button', { name: '수료 팝업 닫기' }));
  expect(screen.queryByRole('dialog')).toBeNull();

  // 수료가 남은 뒤에는 같은 자리가 다음 단계로 바뀐다.
  expect(
    screen
      .getByRole('link', { name: '전략 실험실로 이동하기' })
      .getAttribute('href'),
  ).toBe('/rehearsal');
});

it('이미 수료한 뒤 다시 오면 팝업 없이 전략 실험실 이동만 보여준다', async () => {
  renderPage();
  await screen.findByText('895만원');

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: /수료하기/ })).toBeNull();
  expect(
    screen
      .getByRole('link', { name: '전략 실험실로 이동하기' })
      .getAttribute('href'),
  ).toBe('/rehearsal');
  expect(completeChapter).not.toHaveBeenCalled();
});

it('수료를 저장하지 못하면 팝업 대신 오류를 알린다', async () => {
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
  vi.mocked(completeChapter).mockRejectedValue(new Error('수료 저장 실패'));
  renderPage();
  await screen.findByText('895만원');

  await userEvent.click(
    screen.getByRole('button', { name: 'Chapter 3 수료하기' }),
  );

  expect((await screen.findByRole('alert')).textContent).toContain(
    '수료 저장 실패',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('Chapter 3이 잠겨 있으면 홈으로 보낸다', async () => {
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
  renderPage();

  expect(await screen.findByText('홈 화면')).toBeTruthy();
});

it('기존 세션 결과에 정책이 없으면 미확인으로 표시한다', async () => {
  renderPage();
  expect(await screen.findByText('계산 기준 · 확인 필요')).toBeTruthy();
});

it('새 결과의 계산 기준과 입력 가격 확인 한계를 함께 표시한다', async () => {
  const result = structuredClone(mockChapter3Backtest);
  result.result.versions.calculationPolicy = {
    id: 'recorded-test-policy',
    status: 'RECORDED',
    details: ['거래 수수료·세금을 별도로 차감하지 않아요.'],
    limit: '입력 가격의 배당 반영은 별도 확인이 필요해요.',
  };
  window.sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  renderPage();
  expect(await screen.findByText('계산 기준 · 기록됨')).toBeTruthy();
  expect(
    screen.getByText('입력 가격의 배당 반영은 별도 확인이 필요해요.'),
  ).toBeTruthy();
});
