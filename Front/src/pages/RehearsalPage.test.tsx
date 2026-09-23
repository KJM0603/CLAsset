// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { ApiError } from '@/api/client';
import RehearsalPage from './RehearsalPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';
import {
  getArchiveList,
  getRehearsalAssets,
  loadArchivePortfolio,
  runBacktest,
} from '@/features/rehearsal/api';
import type {
  ArchivePortfolioSummary,
  AssetResponse,
  ExecutionResultResponse,
} from '@/features/rehearsal/types';
vi.mock('@/features/rehearsal/api');
vi.mock('@/features/learning/api');
const stock: AssetResponse[] = [
  {
    code: '005930',
    name: '삼성전자',
    category: 'IT',
    industry: '반도체와반도체장비',
  },
];
const execution = { portfolioId: 7 } as ExecutionResultResponse;
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  localStorage.clear();
});
function Destination() {
  const location = useLocation();
  return (
    <p>
      결과 {location.pathname} {location.state.execution.portfolioId}
    </p>
  );
}
function setup(
  portfolios: ArchivePortfolioSummary[] = [],
  assetItems: AssetResponse[] = stock,
  completedChapters: number[] = [],
) {
  // 성장 단계는 로그인 사용자의 수료 상태에서 나온다.
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  vi.mocked(getLearningStatus).mockResolvedValue(
    learningStatusOf(completedChapters),
  );
  vi.mocked(getArchiveList).mockResolvedValue({ portfolios });
  vi.mocked(getRehearsalAssets).mockResolvedValue(assetItems);
  vi.mocked(runBacktest).mockResolvedValue(execution);
  render(
    <AuthProvider>
      <LearningStatusProvider>
        <MemoryRouter initialEntries={['/rehearsal']}>
          <Routes>
            <Route path="/rehearsal" element={<RehearsalPage />} />
            <Route
              path="/rehearsal/result/:portfolioId"
              element={<Destination />}
            />
          </Routes>
        </MemoryRouter>
      </LearningStatusProvider>
    </AuthProvider>,
  );
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), {
    target: { value },
  });
}
function selectDate(label: string, value: string) {
  const [year, month, day] = value.split('-').map(Number);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
  fireEvent.change(screen.getByLabelText('연도'), {
    target: { value: String(year) },
  });
  fireEvent.change(screen.getByLabelText('월'), {
    target: { value: String(month - 1) },
  });
  fireEvent.click(
    screen.getByRole('gridcell', {
      name: `${year}년 ${month}월 ${day}일`,
    }),
  );
}
async function fill() {
  selectDate('시작일', '2020-01-01');
  selectDate('종료일', '2025-01-01');
  // 자산 금액의 합계가 곧 초기 투자금이라 현금 10만원만 넣으면 실행 조건이 채워진다.
  change('현금 투자금', '10');
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
}
describe('전략 실험실 실행 화면', () => {
  it('학습 단계에 맞는 보관함·직접 입력 캐릭터를 표시한다', async () => {
    setup([], stock, [1, 2, 3]);
    expect(
      await screen.findByAltText(
        '여왕개미 캐릭터가 보관함에서 저장한 전략을 꺼내는 그림',
      ),
    ).toBeTruthy();
    expect(
      screen.getByAltText('여왕개미 캐릭터가 비중을 직접 나누는 그림'),
    ).toBeTruthy();
  });
  it('실행 대기 중에는 연속 제출을 차단한다', async () => {
    setup();
    let finish!: (value: ExecutionResultResponse) => void;
    vi.mocked(runBacktest).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await fill();
    const button = screen.getByRole('button', { name: '전략 실험실 실행하기' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(runBacktest).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText('과거 시장에서 전략을 실행하고 있어요.'),
    ).toBeTruthy();
    expect(
      (
        screen
          .getByText('전략 실험실 입력')
          .closest('fieldset') as HTMLFieldSetElement
      ).disabled,
    ).toBe(true);
    await act(async () => finish(execution));
  });
  it('±1년 버튼으로 종료일을 한 해씩 옮기고 최소 기간을 지킨다', async () => {
    setup();
    selectDate('시작일', '2020-01-01');
    selectDate('종료일', '2021-01-01');

    fireEvent.click(
      screen.getByRole('button', { name: '분석 기간 1년 늘리기' }),
    );
    expect(
      screen.getByRole('button', { name: /종료일.*2022.01.01/ }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: '분석 기간 1년 줄이기' }),
    );
    expect(
      screen.getByRole('button', { name: /종료일.*2021.01.01/ }),
    ).toBeTruthy();
    // 여기서 한 해 더 줄이면 최소 분석 기간 1년을 깨뜨리므로 막는다.
    expect(
      (
        screen.getByRole('button', {
          name: '분석 기간 1년 줄이기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
  it('날짜를 A → B → A로 되돌려도 새 조회를 기다린다', async () => {
    setup();
    await fill();
    vi.mocked(getRehearsalAssets).mockImplementation(
      () => new Promise(() => {}),
    );
    selectDate('시작일', '2021-01-01');
    selectDate('시작일', '2020-01-01');
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getByLabelText('ETF 종목 조회 중')).toBeTruthy();
  });
  it('전액 현금 실행 후 응답과 결과 경로를 전달한다', async () => {
    setup();
    await fill();
    await userEvent.click(
      screen.getByRole('button', { name: '전략 실험실 실행하기' }),
    );
    expect(await screen.findByText('결과 /rehearsal/result/7 7')).toBeTruthy();
    expect(runBacktest).toHaveBeenCalledWith(
      expect.objectContaining({
        totalAmount: 100000,
        cashAmount: 100000,
        etf: [],
        stocks: [],
      }),
    );
  });
  it('합계가 지원 범위를 벗어나거나 잘못된 금액이면 실행을 막는다', async () => {
    setup();
    await fill();
    // 합계가 곧 초기 투자금이라 100,000만원을 넘으면 실행할 수 없다.
    change('현금 투자금', '100001');
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    change('현금 투자금', '1e5');
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('100001');
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
  it('금액 입력에서 숫자 이외의 문자를 받지 않는다', () => {
    setup();
    change('현금 투자금', '1,000');
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('1000');
    change('현금 투자금', '1e3');
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('1000');
    change('현금 투자금', '만원');
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('1000');
  });
  it('두 날짜가 갖춰진 뒤 조회하고 종료일이 바뀌면 다시 조회한다', async () => {
    setup();
    selectDate('시작일', '2020-02-29');
    expect(getRehearsalAssets).not.toHaveBeenCalled();
    expect(
      screen.getAllByText('시작일과 종료일을 선택하면 종목을 조회해요.'),
    ).toHaveLength(2);
    expect(
      (screen.getByRole('button', { name: '10년' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: '1년' }));
    expect(
      screen.getByRole('button', { name: /종료일 2021\.02\.28/ }),
    ).toBeTruthy();
    await waitFor(() => expect(getRehearsalAssets).toHaveBeenCalledTimes(2));
    expect(getRehearsalAssets).toHaveBeenCalledWith(
      'ETF',
      '2020-02-29',
      '2021-02-28',
      expect.any(AbortSignal),
    );
    selectDate('종료일', '2022-02-28');
    await waitFor(() => expect(getRehearsalAssets).toHaveBeenCalledTimes(4));
    expect(getRehearsalAssets).toHaveBeenCalledWith(
      'STOCK',
      '2020-02-29',
      '2022-02-28',
      expect.any(AbortSignal),
    );
  });
  it('실패 후 입력을 보존하고 수동 재시도한다', async () => {
    setup();
    vi.mocked(runBacktest).mockRejectedValueOnce(new Error('일시 오류'));
    await fill();
    await userEvent.click(
      screen.getByRole('button', { name: '전략 실험실 실행하기' }),
    );
    expect(
      await screen.findByText('전략 실험실 결과를 계산하지 못했어요'),
    ).toBeTruthy();
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('10');
    await userEvent.click(
      screen.getByRole('button', { name: '전략 실험실 실행하기' }),
    );
    expect(await screen.findByText('결과 /rehearsal/result/7 7')).toBeTruthy();
  });
  it('이전 날짜의 늦은 응답이 최신 목록을 덮지 않는다', async () => {
    setup();
    const old: Array<(value: AssetResponse[]) => void> = [];
    vi.mocked(getRehearsalAssets).mockImplementation((_type, startDate) =>
      startDate === '2020-01-01'
        ? new Promise((resolve) => old.push(resolve))
        : Promise.resolve(stock),
    );
    selectDate('시작일', '2020-01-01');
    selectDate('종료일', '2025-01-01');
    expect(screen.getByLabelText('ETF 종목 조회 중')).toBeTruthy();
    selectDate('시작일', '2022-01-01');
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: '단일종목 추가',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await act(async () => old.forEach((resolve) => resolve([])));
    await userEvent.click(
      screen.getByRole('button', { name: '단일종목 추가' }),
    );
    expect(screen.getByRole('checkbox', { name: /삼성전자/ })).toBeTruthy();
  });
  it('사용 불가 종목의 금액을 보존하고 실행을 막는다', async () => {
    setup();
    await fill();
    await userEvent.click(
      screen.getByRole('button', { name: '단일종목 추가' }),
    );
    await userEvent.click(screen.getByRole('checkbox', { name: /삼성전자/ }));
    await userEvent.click(screen.getByRole('button', { name: '선택 완료' }));
    vi.mocked(getRehearsalAssets).mockResolvedValue([]);
    selectDate('시작일', '2019-01-01');
    expect(
      await screen.findByText(/변경된 기간에는 사용할 수 없습니다/),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    await userEvent.click(
      screen.getByRole('button', { name: '삼성전자 배분 삭제' }),
    );
    expect(
      (
        screen.getByRole('button', {
          name: '전략 실험실 실행하기',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
  it('조회 오류 후 다시 조회로 복구한다', async () => {
    setup();
    vi.mocked(getRehearsalAssets).mockRejectedValueOnce(new Error('조회 오류'));
    selectDate('시작일', '2020-01-01');
    selectDate('종료일', '2025-01-01');
    await userEvent.click(
      await screen.findByRole('button', { name: '다시 조회' }),
    );
    await waitFor(() => expect(screen.queryByText('ETF 조회 실패')).toBeNull());
  });
  it('보관함 전략을 만원 단위 폼으로 불러온다', async () => {
    setup([
      {
        portfolioId: 11,
        title: '안정형 전략',
        startDate: '2020-01-01',
        endDate: '2025-01-01',
        totalAmount: 10_000_000,
        assetRatios: [],
        returnRate: 0.1,
        maxDrawdown: -0.1,
      },
    ]);
    vi.mocked(loadArchivePortfolio).mockResolvedValue({
      portfolioId: 11,
      title: '안정형 전략',
      totalAmount: 10_000_000,
      startDate: '2020-01-01',
      endDate: '2025-01-01',
      assets: [{ type: 'CASH', amount: 10_000_000 }],
    });
    await userEvent.click(
      await screen.findByRole('button', { name: /보관함 전략/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: /안정형 전략/ }));
    // 총액은 입력이 아니라 자산 합계의 계산 결과로 표시된다.
    expect(screen.getByLabelText('초기 투자금').textContent).toBe('1,000만원');
    expect(
      (
        screen.getByLabelText('현금 투자금', {
          exact: false,
        }) as HTMLInputElement
      ).value,
    ).toBe('1000');
  });
  it('종목명과 코드로 검색해 여러 종목 중 하나를 선택한다', async () => {
    setup(
      [],
      [
        ...stock,
        {
          code: '323410',
          name: '카카오뱅크',
          category: '금융',
          industry: '은행',
        },
      ],
    );
    selectDate('시작일', '2022-01-01');
    selectDate('종료일', '2025-01-01');
    await userEvent.click(
      await screen.findByRole('button', { name: '단일종목 추가' }),
    );
    await userEvent.type(
      screen.getByLabelText('종목명 또는 코드 검색'),
      '323410',
    );
    expect(screen.queryByRole('checkbox', { name: /삼성전자/ })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: /카카오뱅크/ }));
    await userEvent.click(screen.getByRole('button', { name: '선택 완료' }));
    expect(screen.getByText('카카오뱅크')).toBeTruthy();
  });
  it('설정 요약에 배분 비율과 고정 운용 조건을 표시한다', async () => {
    setup();
    await fill();
    expect(screen.getAllByText('100.0%').length).toBeGreaterThan(0);
    expect(screen.getByText(/일시 투자 · 매수 후 보유/)).toBeTruthy();
  });
  it('리밸런싱 주기를 고르면 운용 조건·요약에 반영되고 요청에 담긴다', async () => {
    setup();
    await fill();
    const group = screen.getByRole('radiogroup', { name: '리밸런싱 주기' });
    expect(
      within(group)
        .getByRole('radio', { name: '없음' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText(/^매수 후 보유\. 처음 산 그대로/)).toBeTruthy();

    await userEvent.click(within(group).getByRole('radio', { name: '분기' }));

    expect(
      within(group)
        .getByRole('radio', { name: '분기' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText(/^3개월마다 오른 자산을 팔고/)).toBeTruthy();
    // 설정 요약의 운용 조건 줄: "일시 투자 · 매수 후 보유 / 리밸런싱 분기"
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'STRONG' &&
          /리밸런싱 분기$/.test(element.textContent ?? ''),
      ),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: '전략 실험실 실행하기' }),
    );
    await screen.findByText(/결과 \/rehearsal\/result\/7/);
    expect(runBacktest).toHaveBeenCalledWith(
      expect.objectContaining({ rebalancing: 'QUARTERLY' }),
    );
  });
  it('504 응답은 자동 재시도하지 않고 수동 재시도를 안내한다', async () => {
    setup();
    vi.mocked(runBacktest).mockRejectedValueOnce(
      new ApiError({
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        message: '시간 초과',
      }),
    );
    await fill();
    await userEvent.click(
      screen.getByRole('button', { name: '전략 실험실 실행하기' }),
    );
    expect(
      await screen.findByText(/자동으로 다시 실행하지 않습니다/),
    ).toBeTruthy();
    expect(runBacktest).toHaveBeenCalledTimes(1);
    await userEvent.click(
      screen.getByRole('button', { name: '다시 실행하기' }),
    );
    expect(await screen.findByText('결과 /rehearsal/result/7 7')).toBeTruthy();
  });
  it('모바일 하단 실행 버튼과 전체 화면 종목 선택기를 제공한다', async () => {
    setup();
    expect(
      screen.getByRole('button', { name: '모바일 전략 실험실 실행하기' }),
    ).toBeTruthy();
    selectDate('시작일', '2020-01-01');
    selectDate('종료일', '2025-01-01');
    await userEvent.click(
      await screen.findByRole('button', { name: 'ETF 추가' }),
    );
    expect(screen.getByRole('dialog', { name: 'ETF를 골라요' })).toBeTruthy();
  });
});

it('보관함 목록에 저장 전략의 성과와 자산 비중을 함께 보여준다', async () => {
  setup([
    {
      portfolioId: 11,
      title: '안정형 전략',
      startDate: '2020-01-01',
      endDate: '2025-01-01',
      totalAmount: 10_000_000,
      assetRatios: [
        { type: 'STOCK', ratio: 0.4 },
        { type: 'BOND', ratio: 0.3 },
        { type: 'GOLD', ratio: 0.2 },
        { type: 'CASH', ratio: 0.1 },
      ],
      returnRate: 0.32,
      maxDrawdown: -0.186,
    },
  ]);
  await userEvent.click(
    await screen.findByRole('button', { name: /보관함 전략/ }),
  );

  const card = await screen.findByRole('button', { name: /안정형 전략/ });
  expect(card.textContent).toContain('+32.0%');
  expect(card.textContent).toContain('−18.6%');
  expect(card.textContent).toContain('주식 40% · 채권 30% · 금 20% · 현금 10%');
});

/** 저장순(서버 순서)대로 넷을 준다. 기간·이름 정렬은 이 순서와 모두 달라진다. */
function archiveOf(
  entries: Array<{ id: number; title: string; startDate: string }>,
): ArchivePortfolioSummary[] {
  return entries.map(({ id, title, startDate }) => ({
    portfolioId: id,
    title,
    startDate,
    endDate: '2025-01-01',
    totalAmount: 10_000_000,
    assetRatios: [
      { type: 'STOCK', ratio: 0.4 },
      { type: 'BOND', ratio: 0.3 },
      { type: 'GOLD', ratio: 0.2 },
      { type: 'CASH', ratio: 0.1 },
    ],
    returnRate: 0.1,
    maxDrawdown: -0.1,
  }));
}

const fourStrategies = archiveOf([
  { id: 1, title: '다 전략', startDate: '2018-01-01' },
  { id: 2, title: '가 전략', startDate: '2021-01-01' },
  { id: 3, title: '나 전략', startDate: '2019-01-01' },
  { id: 4, title: '라 전략', startDate: '2022-01-01' },
]);

/** 모달에 보이는 전략 카드 제목만 화면 순서대로 읽는다. */
function shownTitles() {
  const dialog = screen.getByRole('dialog', { name: '저장한 전략 목록' });
  return [...dialog.querySelectorAll('strong')]
    .map((node) => node.textContent)
    .filter((text) => text?.endsWith('전략'));
}

async function openArchive(portfolios: ArchivePortfolioSummary[]) {
  setup(portfolios);
  await userEvent.click(
    await screen.findByRole('button', { name: /보관함 전략/ }),
  );
  await screen.findByRole('dialog', { name: '저장한 전략 목록' });
}

it('저장한 전략이 셋을 넘으면 모달에서 쪽을 나눠 보여준다', async () => {
  await openArchive(fourStrategies);

  expect(shownTitles()).toEqual(['다 전략', '가 전략', '나 전략']);
  await userEvent.click(
    within(
      screen.getByRole('navigation', { name: '저장한 전략 쪽 이동' }),
    ).getByRole('button', { name: '2' }),
  );
  expect(shownTitles()).toEqual(['라 전략']);
});

it('모달에서 기간순·이름순으로 다시 정렬한다', async () => {
  await openArchive(fourStrategies);

  // 기간순은 최근 시작한 전략부터.
  await userEvent.click(screen.getByRole('button', { name: '기간순' }));
  expect(shownTitles()).toEqual(['라 전략', '가 전략', '나 전략']);

  await userEvent.click(screen.getByRole('button', { name: '이름순' }));
  expect(shownTitles()).toEqual(['가 전략', '나 전략', '다 전략']);
});

it('전략이 셋 이하면 쪽 이동 없이 목록만 보여준다', async () => {
  await openArchive(fourStrategies.slice(0, 3));

  expect(shownTitles()).toHaveLength(3);
  expect(
    screen.queryByRole('navigation', { name: '저장한 전략 쪽 이동' }),
  ).toBeNull();
});
