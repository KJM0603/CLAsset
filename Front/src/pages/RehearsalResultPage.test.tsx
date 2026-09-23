// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  configure,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import RehearsalResultPage from './RehearsalResultPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { getResultInterpretation } from '@/features/interpretation/api';
import { postTutorTurn } from '@/features/tutor/api';
import { getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { learningStatusOf } from '@/mocks/handlers/learning';
import {
  getResultComparison,
  getResultGraph,
  getResultIssues,
  loadRehearsalResult,
  saveRehearsalResult,
} from '@/features/rehearsal/api';
import {
  mockExecutionResult,
  mockResultComparison,
  mockResultGraph,
  mockResultIssues,
} from '@/mocks/handlers/rehearsal';

// 그래프는 lazy 청크로 온다. 병렬 실행에서는 첫 렌더가 기본 1초를 넘길 수 있다.
configure({ asyncUtilTimeout: 5000 });

vi.mock('@/features/rehearsal/api');
vi.mock('@/features/learning/api');
vi.mock('@/features/interpretation/api');
vi.mock('@/features/tutor/api');

beforeEach(() => {
  vi.mocked(getResultInterpretation).mockResolvedValue(
    mockResultInterpretation,
  );
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([]));
  vi.mocked(loadRehearsalResult).mockResolvedValue(mockExecutionResult);
  vi.mocked(getResultGraph).mockResolvedValue(mockResultGraph);
  vi.mocked(getResultIssues).mockResolvedValue(mockResultIssues);
  vi.mocked(getResultComparison).mockResolvedValue(mockResultComparison);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.resetAllMocks();
});

/** 차트는 테스트에서 스텁으로 그려진다. 넘어간 옵션으로 계열과 구간 음영을 확인한다. */
function chartOptions(figure: HTMLElement) {
  const raw = figure
    .querySelector('[data-options]')
    ?.getAttribute('data-options');
  return JSON.parse(raw ?? '{}') as {
    series?: unknown[];
    annotations?: {
      xaxis?: { x?: number; x2?: number; fillColor?: string }[];
      yaxis?: { y?: number }[];
    };
  };
}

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
        <Route path="/home" element={<p>홈 화면</p>} />
      </Routes>
    </>
  );
}

function renderPage(path = '/rehearsal/result/1') {
  render(
    <AuthProvider>
      <LearningStatusProvider>
        <MemoryRouter initialEntries={[path]}>
          <ResultRoutes />
        </MemoryRouter>
      </LearningStatusProvider>
    </AuthProvider>,
  );
}

it('URL 직접 접근에서도 결과, 그래프, 자산 비중과 이슈를 복원한다', async () => {
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  // 그래프가 그려지면 요약·선택 지점·연도별 행에 같은 값이 함께 나온다.
  expect(screen.getAllByText('+10.0%').length).toBeGreaterThan(0);
  expect(screen.getAllByText('−20.0%').length).toBeGreaterThan(0);
  const chart = await screen.findByRole('figure', {
    name: /일별 평가금액 그래프/,
  });
  expect(chart.classList.contains('touch-pan-y')).toBe(true);
  // 구간은 종류와 상관없이 한 색으로 그린다. 구분은 번호가 맡는다.
  expect(chartOptions(chart).annotations?.xaxis?.[0]?.fillColor).toBe(
    'var(--color-primary-hover)',
  );
  expect(screen.getByText('시작 자산 비중')).toBeTruthy();
  expect(screen.getByText('최종 자산 비중')).toBeTruthy();
  expect(screen.getByText('20거래일 최대 하락')).toBeTruthy();
  expect(await screen.findByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  expect(screen.getByText(/원인을 단정하지 않아요/)).toBeTruthy();
  // 확인된 사실과 원문 링크는 카드에서 빼고 상세 화면에만 둔다.
  expect(screen.queryByText(/팬데믹으로 선언했다/)).toBeNull();
  expect(screen.queryByRole('link', { name: /공식 원문:/ })).toBeNull();
  // 영향 가능 경로는 카드에 남는다.
  expect(screen.getByText(/공급망 변화가 생산과 비용을 통해/)).toBeTruthy();

  expect(loadRehearsalResult).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  expect(getResultGraph).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  expect(getResultIssues).toHaveBeenCalledWith(1, expect.any(AbortSignal));

  const detail = screen.getByRole('link', {
    name: 'WHO의 코로나19 팬데믹 선언 상세 보기',
    hidden: true,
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
    await screen.findByRole('figure', { name: /일별 평가금액 그래프/ }),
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
    await screen.findByRole('figure', { name: /일별 평가금액 그래프/ }),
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
    await screen.findByText('전략 실험실 결과를 불러오지 못했어요'),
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
    await screen.findByText('저장된 전략 실험실 결과를 찾지 못했어요'),
  ).toBeTruthy();
  cleanup();
  vi.clearAllMocks();

  renderPage('/rehearsal/result/not-a-number');
  expect(screen.getByText('확인할 전략 실험실 결과가 없어요')).toBeTruthy();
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
    await screen.findByText('저장된 전략 실험실 결과를 찾지 못했어요'),
  ).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'ID 1' }));

  expect((await screen.findAllByText('1,100만원')).length).toBeGreaterThan(0);
  expect(
    screen.queryByText('저장된 전략 실험실 결과를 찾지 못했어요'),
  ).toBeNull();
});

async function openSaveDialog() {
  renderPage();
  await screen.findByText('1,100만원');
  await userEvent.click(
    screen.getByRole('button', { name: '이 전략 저장하기' }),
  );
  return screen.getByRole('dialog', { name: '전략 이름을 정해요' });
}

it('전략 이름을 입력해야 보관함에 저장하고 저장 후에는 버튼을 감춘다', async () => {
  vi.mocked(saveRehearsalResult).mockResolvedValue({
    portfolioId: 1,
    title: '안정형 전략',
    isSaved: true,
    savedAt: '2026-09-04T15:30:00+09:00',
  });
  await openSaveDialog();

  expect(screen.getByText('2020.01.01 – 2020.12.31')).toBeTruthy();
  const save = screen.getByRole('button', { name: '저장하기' });
  expect((save as HTMLButtonElement).disabled).toBe(true);

  await userEvent.type(screen.getByLabelText('전략 이름'), '  안정형 전략  ');
  expect(screen.getByText('10 / 30')).toBeTruthy();
  await userEvent.click(save);

  await waitFor(() =>
    expect(saveRehearsalResult).toHaveBeenCalledWith({
      portfolioId: 1,
      title: '안정형 전략',
    }),
  );
  expect(await screen.findByText('보관함에 저장했어요.')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: '이 전략 저장하기' })).toBeNull();
});

it('이미 저장된 전략이면 오류가 아니라 저장된 상태로 알린다', async () => {
  vi.mocked(saveRehearsalResult).mockRejectedValue(
    new ApiError({
      status: 409,
      code: 'PORTFOLIO_ALREADY_SAVED',
      message: '이미 저장된 포트폴리오입니다.',
    }),
  );
  await openSaveDialog();
  await userEvent.type(screen.getByLabelText('전략 이름'), '안정형 전략');
  await userEvent.click(screen.getByRole('button', { name: '저장하기' }));

  expect(
    await screen.findByText('이미 보관함에 저장된 전략이에요.'),
  ).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('저장에 실패하면 팝업을 열어 둔 채 오류를 보여준다', async () => {
  vi.mocked(saveRehearsalResult).mockRejectedValue(
    new ApiError({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: '서버 오류가 발생했습니다.',
    }),
  );
  await openSaveDialog();
  await userEvent.type(screen.getByLabelText('전략 이름'), '안정형 전략');
  await userEvent.click(screen.getByRole('button', { name: '저장하기' }));

  expect(await screen.findByText('서버 오류가 발생했습니다.')).toBeTruthy();
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.queryByText('보관함에 저장했어요.')).toBeNull();
});

it('같은 조건 비교를 카드로 보여주고 내 비중과의 차이를 계산한다', async () => {
  renderPage();

  expect(await screen.findByText('같은 조건에서 다르게 나눴다면')).toBeTruthy();
  expect(screen.getByText('가장 많이 올랐던 배분')).toBeTruthy();
  expect(screen.getByText('가장 덜 떨어졌던 배분')).toBeTruthy();
  // 내 주식 40% 대비 MAX_RETURN은 90%, MIN_MDD는 0%
  expect(screen.getByText(/주식 \+50\.0%p/)).toBeTruthy();
  expect(screen.getByText(/주식 −40\.0%p/)).toBeTruthy();
  expect(screen.getByText('+18.4%')).toBeTruthy();
  expect(screen.getByText('−32.7%')).toBeTruthy();
  // 토글 비교는 비중이 같으므로 리밸런싱 차이를 읽어 준다.
  expect(screen.getByText('같은 배분, 리밸런싱만 다르게')).toBeTruthy();
  expect(screen.getByText('리밸런싱 없음 → 분기 · 3회 실행')).toBeTruthy();
});

it('리밸런싱 없음이면 상단 카드와 요약에 없음으로 표시한다', async () => {
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(screen.getByText('매수 후 보유')).toBeTruthy();
  expect(screen.getByText('시작 자산 비중')).toBeTruthy();
  // 리밸런싱 없음: 라벨 "없음"이 상단 카드와 전략 요약 두 곳에 나온다.
  expect(screen.getAllByText('없음').length).toBeGreaterThanOrEqual(2);
});

it('리밸런싱이 있으면 횟수·매매금액·그래프 마커·목표 비중으로 표시한다', async () => {
  vi.mocked(loadRehearsalResult).mockResolvedValue({
    ...mockExecutionResult,
    portfolio: { ...mockExecutionResult.portfolio, rebalancing: 'QUARTERLY' },
    result: {
      ...mockExecutionResult.result,
      rebalanceCount: 4,
      rebalanceTurnover: 1_200_000,
    },
  });
  vi.mocked(getResultGraph).mockResolvedValue({
    ...mockResultGraph,
    rebalanceDates: ['2020-04-02', '2020-07-02'],
  });
  renderPage();

  expect(await screen.findByText('분기 · 4회')).toBeTruthy();
  expect(
    screen.getByText('누적 매매 120만원 · 처음 비중으로 4번 되돌렸어요'),
  ).toBeTruthy();
  expect(screen.getByText('목표 자산 비중')).toBeTruthy();
  const chart = await screen.findByRole('figure', {
    name: /일별 평가금액 그래프/,
  });
  // 시작금 기준선 1개 + 리밸런싱 마커 2개. 마커는 폭이 없어 x2가 없다.
  const annotations = chartOptions(chart).annotations;
  expect(annotations?.yaxis).toHaveLength(1);
  expect(
    (annotations?.xaxis ?? []).filter((item) => item.x2 === undefined),
  ).toHaveLength(2);
  expect(screen.getByText('리밸런싱 실행일 2회')).toBeTruthy();
});

const comparisonGraph = {
  ...mockResultGraph,
  portfolioId: 901,
  resultId: 901,
  points: mockResultGraph.points.map((point) => ({
    ...point,
    value: point.value + 500_000,
  })),
};

it('비교를 그래프에 겹쳤다가 다시 뺄 수 있다', async () => {
  vi.mocked(getResultGraph).mockImplementation((portfolioId) =>
    Promise.resolve(portfolioId === 1 ? mockResultGraph : comparisonGraph),
  );
  renderPage();
  await screen.findByText('같은 조건에서 다르게 나눴다면');
  const [overlayButton] = screen.getAllByRole('button', {
    name: '그래프에 겹쳐 보기',
  });

  await userEvent.click(overlayButton!);

  const chart = await screen.findByRole('figure', {
    name: /가장 많이 올랐던 배분을 함께 보여줍니다/,
  });
  expect(chartOptions(chart).series).toHaveLength(2);
  expect(getResultGraph).toHaveBeenCalledWith(901, expect.anything());

  await userEvent.click(
    screen.getByRole('button', { name: '그래프에서 빼기' }),
  );

  expect(
    screen.getByRole('figure', { name: /^일별 평가금액 그래프\. 좌우/ }),
  ).toBeTruthy();
});

it('비교 그래프 조회가 실패하면 기준 그래프는 그대로 두고 알린다', async () => {
  vi.mocked(getResultGraph).mockImplementation((portfolioId) =>
    portfolioId === 1
      ? Promise.resolve(mockResultGraph)
      : Promise.reject(new Error('비교 그래프를 불러오지 못했어요.')),
  );
  renderPage();
  await screen.findByText('같은 조건에서 다르게 나눴다면');

  await userEvent.click(
    screen.getAllByRole('button', { name: '그래프에 겹쳐 보기' })[0]!,
  );

  expect(
    await screen.findByText('비교 그래프를 불러오지 못했어요.'),
  ).toBeTruthy();
  expect(
    chartOptions(screen.getByRole('figure', { name: /일별 평가금액 그래프/ }))
      .series,
  ).toHaveLength(1);
});

it('비교 조회 실패는 결과 화면을 막지 않고 다시 시도할 수 있다', async () => {
  vi.mocked(getResultComparison).mockRejectedValueOnce(
    new ApiError({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: '서버 오류가 발생했습니다.',
    }),
  );
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(
    await screen.findByText('같은 조건 비교를 불러오지 못했어요'),
  ).toBeTruthy();

  await userEvent.click(
    screen.getByRole('button', { name: '비교 다시 불러오기' }),
  );

  expect(await screen.findByText('같은 조건에서 다르게 나눴다면')).toBeTruthy();
});

it('구간마다 자산별 수익률과 성과 기여를 보여준다', async () => {
  renderPage();

  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(screen.getByText('자산별 구간 수익률과 성과 기여')).toBeTruthy();
  // MDD 구간의 주식: 비중 38%, 수익률 −28.0%, 기여 −12.0%p
  expect(screen.getByText('비중 38%')).toBeTruthy();
  expect(screen.getByText('−28.0%')).toBeTruthy();
  expect(screen.getByText('· 기여 −12.0%p')).toBeTruthy();
  expect(screen.getByText('· 기여 +1.0%p')).toBeTruthy();
  // assets가 빈 구간은 기여 영역을 만들지 않는다
  expect(screen.getAllByText('자산별 구간 수익률과 성과 기여')).toHaveLength(1);
});

it('명세에 없는 이슈 코드가 와도 코드 문자열 그대로 보여주고 깨지지 않는다', async () => {
  const [interval] = mockResultIssues.intervals;
  const [issue] = interval!.issues;
  vi.mocked(getResultIssues).mockResolvedValue({
    ...mockResultIssues,
    intervals: [
      {
        ...interval!,
        issues: [
          {
            ...issue!,
            eventType: 'UNKNOWN_EVENT',
            relatedAssets: ['CRYPTO'],
            possibleImpactPaths: [
              { type: 'CRYPTO', text: '알 수 없는 자산군' },
            ],
          },
        ],
      },
    ],
  });
  renderPage();

  expect(await screen.findByText('UNKNOWN_EVENT')).toBeTruthy();
  expect(screen.getByText('CRYPTO')).toBeTruthy();
});

it('초기 투자금이 다른 비교는 그래프에 겹치지 않고 이유를 알린다', async () => {
  const [first, ...rest] = mockResultComparison.comparisons;
  vi.mocked(getResultComparison).mockResolvedValue({
    ...mockResultComparison,
    comparisons: [
      {
        ...first!,
        portfolio: { ...first!.portfolio, totalAmount: 20_000_000 },
      },
      ...rest,
    ],
  });
  renderPage();
  await screen.findByText('같은 조건에서 다르게 나눴다면');

  await userEvent.click(
    screen.getAllByRole('button', { name: '그래프에 겹쳐 보기' })[0]!,
  );

  expect(
    await screen.findByText(
      '초기 투자금이 달라 이 배분은 그래프에 겹쳐 볼 수 없어요.',
    ),
  ).toBeTruthy();
  expect(getResultGraph).not.toHaveBeenCalledWith(901, expect.anything());
  expect(
    chartOptions(screen.getByRole('figure', { name: /일별 평가금액 그래프/ }))
      .series,
  ).toHaveLength(1);
});

it('결과 해석은 결과 화면이 열릴 때 한 번만 조회하고, 구간 카드로 열고 범위를 바꿔도 다시 조회하지 않는다', async () => {
  renderPage();
  expect(await screen.findByText('1,100만원')).toBeTruthy();
  expect(await screen.findByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  // 떠 있는 AI 튜터를 처음부터 보여주려고 해석을 미리 받아 둔다. 섹션은 접힌 채로 둔다.
  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('group', { name: '해석 범위' })).toBeNull();

  const [first, second] = screen.getAllByRole('button', {
    name: '이 구간 해석 보기',
  });
  expect(first!.getAttribute('aria-pressed')).toBe('false');
  await userEvent.click(first!);

  expect(first!.getAttribute('aria-pressed')).toBe('true');
  const section = screen.getByRole('region', { name: '결과 해석' });
  // 키보드·스크린리더 사용자가 새로 열린 해석부터 읽도록 섹션 제목으로 포커스를 옮긴다.
  expect(document.activeElement).toBe(
    within(section).getByRole('heading', { name: '결과 해석', level: 2 }),
  );
  expect(
    await within(section).findByRole('region', {
      name: '계산으로 확인한 사실',
    }),
  ).toBeTruthy();
  expect(
    within(section)
      .getByRole('button', { name: '구간 1' })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  // 사건 층은 결과 화면이 이미 조회한 경제 이슈 응답을 쓴다.
  expect(
    within(
      within(section).getByRole('region', { name: '출처로 확인한 사건' }),
    ).getByRole('heading', { name: 'WHO의 코로나19 팬데믹 선언' }),
  ).toBeTruthy();

  await userEvent.click(
    within(section).getByRole('button', { name: '전체 기간' }),
  );
  expect(first!.getAttribute('aria-pressed')).toBe('false');
  await userEvent.click(second!);
  expect(second!.getAttribute('aria-pressed')).toBe('true');
  expect(
    within(section)
      .getByRole('button', { name: '구간 2' })
      .getAttribute('aria-pressed'),
  ).toBe('true');

  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
  expect(getResultInterpretation).toHaveBeenCalledWith(
    1,
    expect.any(AbortSignal),
  );
  expect(getResultIssues).toHaveBeenCalledTimes(1);
});

it('결과 해석 조회가 실패해도 결과 화면은 두고 해석만 다시 시도한다', async () => {
  vi.mocked(getResultInterpretation).mockRejectedValueOnce(
    new Error('해석 연결 실패'),
  );
  renderPage();
  expect(await screen.findByText('1,100만원')).toBeTruthy();

  await userEvent.click(
    screen.getByRole('button', { name: '전체 기간 해석 보기' }),
  );

  expect(await screen.findByText('결과 해석을 불러오지 못했어요')).toBeTruthy();
  expect(screen.getAllByText('1,100만원').length).toBeGreaterThan(0);
  await userEvent.click(
    screen.getByRole('button', { name: '해석 다시 불러오기' }),
  );
  expect(
    await screen.findByRole('region', { name: '가능한 설명과 한계' }),
  ).toBeTruthy();
  expect(getResultInterpretation).toHaveBeenCalledTimes(2);
  expect(loadRehearsalResult).toHaveBeenCalledTimes(1);
});

it('실행 결과를 받지 못하면 해석을 조회하지 않고 AI 챗봇 런처도 보여주지 않는다', async () => {
  vi.mocked(loadRehearsalResult).mockRejectedValue(
    new ApiError({ status: 404, code: 'RESULT_NOT_FOUND', message: '없음' }),
  );
  renderPage();

  expect(await screen.findByText(/결과를 찾지 못했어요/)).toBeTruthy();
  expect(getResultInterpretation).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'AI 챗봇 열기' })).toBeNull();
});

it('해석 조회가 실패하면 AI 챗봇 런처를 보여주지 않고, 다시 시도해 성공하면 보여준다', async () => {
  vi.mocked(getResultInterpretation).mockRejectedValueOnce(
    new Error('해석 연결 실패'),
  );
  renderPage();
  expect(await screen.findByText('1,100만원')).toBeTruthy();
  await waitFor(() => expect(getResultInterpretation).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: 'AI 챗봇 열기' })).toBeNull();

  await userEvent.click(
    screen.getByRole('button', { name: '전체 기간 해석 보기' }),
  );
  await userEvent.click(
    await screen.findByRole('button', { name: '해석 다시 불러오기' }),
  );

  expect(
    await screen.findByRole('button', { name: 'AI 챗봇 열기' }),
  ).toBeTruthy();
});

it('해석 섹션의 AI 챗봇과 같이 읽어 보기는 보고 있는 범위로 채팅 창을 열고, 해석을 접어도 대화가 남는다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue({
    turnId: 'turn-1',
    source: 'LLM',
    scopeId: 'I2',
    factIds: [],
    issueIds: [],
    explanation: {
      feedback: '괜찮아요. 쉬운 말로 먼저 풀어 볼게요.',
      body: null,
      limit: null,
      conceptIds: [],
      misconceptionIds: [],
    },
    next: null,
    notice: null,
  });
  renderPage();
  // 해석 섹션을 열지 않아도 런처가 처음부터 보인다.
  expect(
    await screen.findByRole('button', { name: 'AI 챗봇 열기' }),
  ).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: 'AI 챗봇' })).toBeNull();

  await userEvent.click(
    screen.getAllByRole('button', { name: '이 구간 해석 보기' })[1]!,
  );
  const section = screen.getByRole('region', { name: '결과 해석' });
  await userEvent.click(
    await within(section).findByRole('button', {
      name: 'AI 챗봇과 같이 읽어 보기',
    }),
  );

  const dialog = screen.getByRole('dialog', { name: 'AI 챗봇' });
  expect(
    within(within(dialog).getByRole('group', { name: '챗봇과 읽을 범위' }))
      .getByRole('button', { name: '구간 2' })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  // 비모달이라 창이 열려 있어도 뒤의 결과 화면을 계속 쓸 수 있다.
  expect(within(section).getByRole('button', { name: '구간 2' })).toBeTruthy();

  await userEvent.click(
    within(within(dialog).getByRole('group', { name: '답 고르기' })).getByRole(
      'button',
      { name: '잘 모르겠어요' },
    ),
  );
  expect(
    await within(dialog).findByText('괜찮아요. 쉬운 말로 먼저 풀어 볼게요.'),
  ).toBeTruthy();
  expect(postTutorTurn).toHaveBeenCalledWith(
    expect.objectContaining({ portfolioId: 1, scopeId: 'I2' }),
    expect.any(AbortSignal),
  );

  await userEvent.click(
    within(section).getAllByRole('button', { name: '해석 접기' })[0]!,
  );
  expect(
    within(section).getByRole('button', { name: '전체 기간 해석 보기' }),
  ).toBeTruthy();
  expect(
    within(screen.getByRole('dialog', { name: 'AI 챗봇' })).getByText(
      '괜찮아요. 쉬운 말로 먼저 풀어 볼게요.',
    ),
  ).toBeTruthy();
  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
});

it('경제 이슈 조회가 실패하면 사건 층은 아래 경제 이슈에서 다시 시도하도록 안내한다', async () => {
  vi.mocked(getResultIssues).mockRejectedValue(new Error('이슈 연결 실패'));
  renderPage();
  expect(await screen.findByText('경제 이슈를 불러오지 못했어요')).toBeTruthy();

  await userEvent.click(
    screen.getAllByRole('button', { name: '이 구간 해석 보기' })[0]!,
  );

  const events = await screen.findByRole('region', {
    name: '출처로 확인한 사건',
  });
  expect(
    within(events).getByText(
      '경제 이슈를 불러오지 못했어요. 아래 경제 이슈에서 다시 시도해 주세요.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: '경제 이슈 다시 불러오기' }),
  ).toBeTruthy();
});

it('과거 결과에는 현재 계산 기준을 추정해서 표시하지 않는다', async () => {
  renderPage();
  const notice = await screen.findByRole('region', {
    name: '이 결과의 계산 기준',
  });
  expect(within(notice).getByText('계산 기준 · 확인 필요')).toBeTruthy();
});

it('새 실행과 과거 비교 결과의 계산 기준을 각각 표시한다', async () => {
  const result = structuredClone(mockExecutionResult);
  result.result.versions.calculationPolicy = {
    id: 'recorded-test-policy',
    status: 'RECORDED',
    details: ['거래 수수료·세금을 별도로 차감하지 않아요.'],
    limit: '입력 가격의 배당 반영은 별도 확인이 필요해요.',
  };
  vi.mocked(loadRehearsalResult).mockResolvedValue(result);
  renderPage();
  const notice = await screen.findByRole('region', {
    name: '이 결과의 계산 기준',
  });
  expect(within(notice).getByText('계산 기준 · 기록됨')).toBeTruthy();
  expect(await screen.findAllByText('계산 기준 · 확인 필요')).not.toHaveLength(
    0,
  );
});
