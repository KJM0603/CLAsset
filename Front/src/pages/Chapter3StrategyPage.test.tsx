// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import Chapter3StrategyPage from './Chapter3StrategyPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  completeChapter,
  getChapter3Assets,
  getChapter3Scenario,
  getLearningStatus,
  runChapter3Backtest,
} from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import {
  mockChapter3Assets,
  mockChapter3Backtest,
  mockChapter3Scenario,
} from '@/mocks/data/chapter3';
import { learningStatusOf } from '@/mocks/handlers/learning';

vi.mock('@/features/learning/api');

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
  vi.mocked(getChapter3Scenario).mockResolvedValue(mockChapter3Scenario);
  vi.mocked(getChapter3Assets).mockImplementation((_scenarioId, type) =>
    Promise.resolve(mockChapter3Assets[type]),
  );
  vi.mocked(runChapter3Backtest).mockResolvedValue(mockChapter3Backtest);
  // 기본은 Chapter 2까지 수료한 사용자. 잠금 테스트만 따로 비운다.
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 3,
    completed: true,
  });
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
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
      <LearningStatusProvider>
        <MemoryRouter initialEntries={['/learning/chapters/3']}>
          <Routes>
            <Route
              path="/learning/chapters/3"
              element={<Chapter3StrategyPage />}
            />
            <Route path="/home" element={<Destination />} />
            <Route
              path="/learning/chapter3/:scenarioId/result"
              element={<Destination />}
            />
          </Routes>
        </MemoryRouter>
      </LearningStatusProvider>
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
  it('서버 상태에서 Chapter 3이 잠겨 있으면 홈으로 보낸다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup();

    expect(await screen.findByLabelText('현재 주소')).toHaveProperty(
      'textContent',
      '/home',
    );
  });

  it('기간을 보내지 않고 시나리오 전용 API로 종목을 조회한다', async () => {
    setup();

    await waitFor(() => {
      expect(getChapter3Assets).toHaveBeenCalledWith(
        'SCENARIO_01',
        'ETF',
        expect.anything(),
      );
    });
    expect(getChapter3Assets).toHaveBeenCalledWith(
      'SCENARIO_01',
      'STOCK',
      expect.anything(),
    );
    expect(getChapter3Scenario).toHaveBeenCalledWith(
      'SCENARIO_01',
      expect.anything(),
    );
  });

  it('서버가 준 결정 시점과 평가 기간을 고정 조건으로 보여준다', async () => {
    setup();

    expect(await screen.findByText('2020년 2월 18일 장 마감')).toBeTruthy();
    expect(
      screen.getAllByText('2020.02.19 – 2020.03.23').length,
    ).toBeGreaterThan(0);
  });

  it('학습 화면 번호는 보여주지 않는다', async () => {
    setup();

    await screen.findByText('2020년 2월 18일 장 마감');
    expect(screen.queryByText(/11 \/ 11/)).toBeNull();
  });

  it('시나리오를 못 불러오면 다시 시도할 수 있다', async () => {
    const user = userEvent.setup();
    vi.mocked(getChapter3Scenario).mockRejectedValueOnce(
      new Error('시나리오 조회 실패'),
    );
    setup();

    expect(
      await screen.findByText('시나리오를 불러오지 못했어요'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(await screen.findByText('2020년 2월 18일 장 마감')).toBeTruthy();
  });

  it('고를 수 있는 종목이 없으면 추가 버튼을 막고 안내한다', async () => {
    vi.mocked(getChapter3Assets).mockImplementation((_scenarioId, type) =>
      Promise.resolve(type === 'ETF' ? [] : mockChapter3Assets.STOCK),
    );
    setup();

    expect(
      await screen.findByText(
        /이 학습용 평가 기간에 고를 수 있는 ETF가 없어요/,
      ),
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: '＋ ETF 추가' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: '＋ 단일종목 추가',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('경제 이슈를 한 장씩 보여 주고 양쪽 끝에서 순환한다', async () => {
    const user = userEvent.setup();
    setup();

    const titles = mockChapter3Scenario.economicIssues.map(
      (issue) => issue.title,
    );
    const shown = () =>
      screen.getByRole('heading', {
        level: 3,
        name: new RegExp(titles.join('|')),
      }).textContent;
    const next = () =>
      user.click(screen.getByRole('button', { name: '다음 상황 보기' }));
    const previous = () =>
      user.click(screen.getByRole('button', { name: '이전 상황 보기' }));

    const track = () =>
      screen.getByRole('article', { name: /번째/ }).firstElementChild!
        .firstElementChild as HTMLElement;

    await screen.findByText('2020년 2월 18일 장 마감');
    // 세 장이 한 줄에 있지만 읽히는 건 지금 장 하나뿐이다.
    expect(
      screen.queryByRole('heading', { level: 3, name: titles[1]! }),
    ).toBeNull();
    expect(shown()).toBe(titles[0]);
    expect(track().style.transform).toBe('translateX(-0%)');

    await next();
    expect(shown()).toBe(titles[1]);
    // 장이 바뀌면 줄 전체가 한 칸 밀린다.
    expect(track().style.transform).toBe('translateX(-100%)');
    await next();
    expect(shown()).toBe(titles[2]);
    await next();
    expect(shown()).toBe(titles[0]);

    // 첫 장에서 이전을 누르면 마지막으로 돌아간다.
    await previous();
    expect(shown()).toBe(titles[2]);
    await previous();
    expect(shown()).toBe(titles[1]);
  });

  it('합계가 맞아도 금액이 0인 종목이 있으면 확정을 막는다', async () => {
    const user = userEvent.setup();
    setup();

    await waitFor(() => expect(runButton().disabled).toBe(true));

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

  it('기간과 총액을 빼고 배분만 보내 실행하고 결과를 탭에 남긴다', async () => {
    const user = userEvent.setup();
    setup();

    await pickEtf(user);
    await user.clear(screen.getByLabelText('KODEX 200 투자금'));
    await user.type(screen.getByLabelText('KODEX 200 투자금'), '1000');

    await waitFor(() => {
      expect(runButton().disabled).toBe(false);
    });
    await user.click(runButton());

    expect(runChapter3Backtest).toHaveBeenCalledWith('SCENARIO_01', {
      etf: [{ code: '069500', amount: 10_000_000 }],
      stocks: [],
      bondAmount: 0,
      goldAmount: 0,
      cashAmount: 0,
    });
    await waitFor(() => {
      expect(screen.getByLabelText('현재 주소').textContent).toBe(
        '/learning/chapter3/SCENARIO_01/result',
      );
    });
    // 수료는 결과 화면의 "수료 완료" 버튼이 남긴다. 실행만으로는 수료가 아니다.
    expect(completeChapter).not.toHaveBeenCalled();
    expect(
      window.sessionStorage.getItem('chapter3:SCENARIO_01:backtest-result'),
    ).toBe(JSON.stringify(mockChapter3Backtest));
  });

  it('실행이 실패하면 결과 화면으로 넘기지 않는다', async () => {
    vi.mocked(runChapter3Backtest).mockRejectedValue(new Error('실행 실패'));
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
    expect(screen.queryByLabelText('현재 주소')).toBeNull();
    expect(
      window.sessionStorage.getItem('chapter3:SCENARIO_01:backtest-result'),
    ).toBeNull();
  });
});
