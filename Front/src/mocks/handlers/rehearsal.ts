import type {
  AssetGroup,
  AssetResponse,
  AssetType,
  ArchiveListResponse,
  ArchiveLoadResponse,
  BacktestRequest,
  ExecutionResultResponse,
  HoldingContribution,
  ResultComparisonResponse,
  RebalancingPolicy,
  ResultGraphResponse,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';
import {
  isValidDate,
  REBALANCING_OPTIONS,
  validateForm,
} from '@/features/rehearsal/rehearsalForm';
import type { MockScenario } from '@/mocks/scenario';

const assets: Record<AssetType, Array<AssetResponse & { since: string }>> = {
  ETF: [
    {
      code: '069500',
      name: 'KODEX 200',
      category: '국내 시장지수',
      industry: null,
      since: '2002-10-14',
    },
    {
      code: '102110',
      name: 'TIGER 200',
      category: '국내 시장지수',
      industry: null,
      since: '2008-04-03',
    },
    {
      code: '133690',
      name: 'TIGER 미국나스닥100',
      category: '해외 주식',
      industry: null,
      since: '2010-10-18',
    },
    {
      code: '360750',
      name: 'TIGER 미국S&P500',
      category: '해외 주식',
      industry: null,
      since: '2020-08-07',
    },
    {
      code: '091160',
      name: 'KODEX 반도체',
      category: '국내 업종·테마',
      industry: null,
      since: '2006-06-27',
    },
    {
      code: '091170',
      name: 'KODEX 은행',
      category: '국내 업종·테마',
      industry: null,
      since: '2006-06-27',
    },
  ],
  STOCK: [
    {
      code: '005930',
      name: '삼성전자',
      category: 'IT',
      industry: '반도체와반도체장비',
      since: '1975-06-11',
    },
    {
      code: '000660',
      name: 'SK하이닉스',
      category: 'IT',
      industry: '반도체와반도체장비',
      since: '1996-12-26',
    },
    {
      code: '105560',
      name: 'KB금융',
      category: '금융',
      industry: '은행',
      since: '2008-10-10',
    },
    {
      code: '402340',
      name: 'SK스퀘어',
      category: 'IT',
      industry: '반도체와반도체장비',
      since: '2021-11-29',
    },
    {
      code: '012450',
      name: '한화에어로스페이스',
      category: '산업재',
      industry: '우주항공과국방',
      since: '1987-04-01',
    },
    {
      code: '051910',
      name: 'LG화학',
      category: '소재',
      industry: '화학',
      since: '2001-04-25',
    },
    {
      code: '028260',
      name: '삼성물산',
      category: '산업재',
      industry: '복합기업',
      since: '2014-07-14',
    },
    {
      code: '005380',
      name: '현대차',
      category: '경기관련소비재',
      industry: '자동차',
      since: '1974-06-28',
    },
    {
      code: '207940',
      name: '삼성바이오로직스',
      category: '건강관리',
      industry: '제약',
      since: '2016-11-10',
    },
    {
      code: '000720',
      name: '현대건설',
      category: '산업재',
      industry: '건설',
      since: '1984-12-22',
    },
    {
      code: '005490',
      name: 'POSCO홀딩스',
      category: '소재',
      industry: '철강',
      since: '1988-06-10',
    },
    {
      code: '015760',
      name: '한국전력공사',
      category: '유틸리티',
      industry: '전기유틸리티',
      since: '1989-08-10',
    },
    {
      code: '035420',
      name: 'NAVER',
      category: '커뮤니케이션서비스',
      industry: '양방향미디어와서비스',
      since: '2002-10-29',
    },
    {
      code: '017670',
      name: 'SK텔레콤',
      category: '커뮤니케이션서비스',
      industry: '무선통신서비스',
      since: '1989-11-06',
    },
    {
      code: '086280',
      name: '현대글로비스',
      category: '산업재',
      industry: '항공화물운송과물류',
      since: '2005-12-23',
    },
    {
      code: '323410',
      name: '카카오뱅크',
      category: '금융',
      industry: '은행',
      since: '2021-08-06',
    },
  ],
};
const archive: ArchiveLoadResponse = {
  portfolioId: 11,
  title: '안정형 전략',
  totalAmount: 10_000_000,
  startDate: '2020-01-01',
  endDate: '2025-01-01',
  assets: [
    { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 2_000_000 },
    { type: 'STOCK', code: '005930', name: '삼성전자', amount: 2_000_000 },
    { type: 'BOND', amount: 3_000_000 },
    { type: 'GOLD', amount: 2_000_000 },
    { type: 'CASH', amount: 1_000_000 },
  ],
  // 불러오기 복원 시연용. 결과 화면 목(mockExecutionResult)은 없음이다.
  rebalancing: 'QUARTERLY',
};
const archiveList: ArchiveListResponse = {
  portfolios: [
    {
      portfolioId: archive.portfolioId,
      title: archive.title,
      startDate: archive.startDate,
      endDate: archive.endDate,
      totalAmount: archive.totalAmount,
      assetRatios: [
        { type: 'STOCK', ratio: 0.4 },
        { type: 'BOND', ratio: 0.3 },
        { type: 'GOLD', ratio: 0.2 },
        { type: 'CASH', ratio: 0.1 },
      ],
      returnRate: 0.32,
      maxDrawdown: -0.186,
    },
    {
      portfolioId: 12,
      title: '금 늘린 방어형',
      startDate: '2020-01-02',
      endDate: '2025-12-31',
      totalAmount: 10_000_000,
      assetRatios: [
        { type: 'STOCK', ratio: 0.3 },
        { type: 'BOND', ratio: 0.4 },
        { type: 'GOLD', ratio: 0.1 },
        { type: 'CASH', ratio: 0.2 },
      ],
      returnRate: 0.451,
      maxDrawdown: -0.124,
    },
  ],
};
/** 목 모드에서 중복 저장 409를 재현하려고 저장한 Portfolio를 기억한다. */
const savedPortfolios = new Set<number>();
/** 보관함에서 제외한 Portfolio. 목록에서 빠지고 재삭제는 409가 된다. */
const removedPortfolios = new Set<number>();
const fail = (code = 'INVALID_REQUEST', status = 400) =>
  Response.json(
    {
      status,
      code,
      message:
        status === 500
          ? '서버 오류가 발생했습니다. 다시 시도해 주세요.'
          : '입력값과 시작일의 종목을 확인해 주세요.',
    },
    { status },
  );

export const mockExecutionResult: ExecutionResultResponse = {
  portfolioId: 1,
  resultId: 1,
  portfolio: {
    totalAmount: 10_000_000,
    startDate: '2020-01-01',
    endDate: '2020-12-31',
    assets: [
      { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 4_000_000 },
      { type: 'BOND', amount: 3_000_000 },
      { type: 'GOLD', amount: 2_000_000 },
      { type: 'CASH', amount: 1_000_000 },
    ],
    rebalancing: 'NONE',
  },
  result: {
    actualStartDate: '2020-01-02',
    actualEndDate: '2020-12-30',
    finalValue: 11_000_000,
    returnRate: 0.1,
    maxDrawdown: -0.2,
    rebalanceCount: 0,
    rebalanceTurnover: 0,
    endAssetRatios: [
      { type: 'STOCK', ratio: 0.45 },
      { type: 'BOND', ratio: 0.28 },
      { type: 'GOLD', ratio: 0.18 },
      { type: 'CASH', ratio: 0.09 },
    ],
    versions: {
      financialDataVersion: 'fixture-financial.v1',
      calculationPolicyVersion: 'calc-policy-v1.3',
      issueDataVersion: 'fixture-handoff.v2',
    },
  },
  intervals: [
    {
      intervalId: 1,
      types: ['MDD', 'DOWN20'],
      startDate: '2020-02-19',
      endDate: '2020-03-23',
      returnRate: -0.2,
      assets: [
        { type: 'STOCK', ratio: 0.38, returnRate: -0.28, contribution: -0.12 },
        { type: 'BOND', ratio: 0.32, returnRate: 0.03, contribution: 0.01 },
        { type: 'GOLD', ratio: 0.2, returnRate: -0.04, contribution: -0.01 },
        { type: 'CASH', ratio: 0.1, returnRate: 0, contribution: 0 },
      ],
    },
    {
      intervalId: 2,
      types: ['UP20'],
      startDate: '2020-03-23',
      endDate: '2020-04-20',
      returnRate: 0.17,
      assets: [],
    },
  ],
};

export const mockResultGraph: ResultGraphResponse = {
  portfolioId: 1,
  resultId: 1,
  currency: 'KRW',
  actualStartDate: '2020-01-02',
  actualEndDate: '2020-12-30',
  points: [
    { date: '2020-01-02', value: 10_000_000 },
    { date: '2020-02-19', value: 10_400_000 },
    { date: '2020-03-23', value: 8_320_000 },
    { date: '2020-04-20', value: 9_734_400 },
    { date: '2020-08-03', value: 10_620_000 },
    { date: '2020-12-30', value: 11_000_000 },
  ],
  rebalanceDates: [],
};

/** 비교용 자식 Portfolio. 원본과 같은 기간·투자금에서 네 자산 비중만 다르다. */
export const mockResultComparison: ResultComparisonResponse = {
  portfolioId: 1,
  comparisons: [
    {
      comparisonType: 'MAX_RETURN',
      portfolio: {
        portfolioId: 901,
        totalAmount: 10_000_000,
        startDate: '2020-01-01',
        endDate: '2020-12-31',
        assets: [
          { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 9_000_000 },
          { type: 'BOND', amount: 0 },
          { type: 'GOLD', amount: 1_000_000 },
          { type: 'CASH', amount: 0 },
        ],
        rebalancing: 'NONE',
      },
      result: {
        resultId: 901,
        actualStartDate: '2020-01-02',
        actualEndDate: '2020-12-30',
        finalValue: 11_840_000,
        returnRate: 0.184,
        maxDrawdown: -0.327,
        rebalanceCount: 0,
        rebalanceTurnover: 0,
        endAssetRatios: [
          { type: 'STOCK', ratio: 0.91 },
          { type: 'BOND', ratio: 0 },
          { type: 'GOLD', ratio: 0.09 },
          { type: 'CASH', ratio: 0 },
        ],
      },
      intervals: [],
    },
    {
      comparisonType: 'MIN_MDD',
      portfolio: {
        portfolioId: 902,
        totalAmount: 10_000_000,
        startDate: '2020-01-01',
        endDate: '2020-12-31',
        assets: [
          { type: 'BOND', amount: 3_000_000 },
          { type: 'GOLD', amount: 1_000_000 },
          { type: 'CASH', amount: 6_000_000 },
        ],
        rebalancing: 'NONE',
      },
      result: {
        resultId: 902,
        actualStartDate: '2020-01-02',
        actualEndDate: '2020-12-30',
        finalValue: 10_260_000,
        returnRate: 0.026,
        maxDrawdown: -0.032,
        rebalanceCount: 0,
        rebalanceTurnover: 0,
        endAssetRatios: [
          { type: 'STOCK', ratio: 0 },
          { type: 'BOND', ratio: 0.3 },
          { type: 'GOLD', ratio: 0.1 },
          { type: 'CASH', ratio: 0.6 },
        ],
      },
      intervals: [],
    },
    {
      // 같은 배분, 리밸런싱만 다르게: 원본(없음)과 비중은 같고 정책만 분기
      comparisonType: 'REBALANCING_TOGGLE',
      portfolio: {
        portfolioId: 903,
        totalAmount: 10_000_000,
        startDate: '2020-01-01',
        endDate: '2020-12-31',
        assets: [
          { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 4_000_000 },
          { type: 'BOND', amount: 3_000_000 },
          { type: 'GOLD', amount: 2_000_000 },
          { type: 'CASH', amount: 1_000_000 },
        ],
        rebalancing: 'QUARTERLY',
      },
      result: {
        resultId: 903,
        actualStartDate: '2020-01-02',
        actualEndDate: '2020-12-30',
        finalValue: 10_850_000,
        returnRate: 0.085,
        maxDrawdown: -0.17,
        rebalanceCount: 3,
        rebalanceTurnover: 900_000,
        endAssetRatios: [
          { type: 'STOCK', ratio: 0.42 },
          { type: 'BOND', ratio: 0.3 },
          { type: 'GOLD', ratio: 0.19 },
          { type: 'CASH', ratio: 0.09 },
        ],
      },
      intervals: [],
    },
  ],
};

/** 비교 곡선은 원본과 다르게만 보이면 되므로 자산별로 배율 하나만 준다. */
const comparisonSwing: Record<number, number> = {
  901: 1.6,
  902: 0.2,
  903: 0.8,
};

const comparisonGraphs: ResultGraphResponse[] =
  mockResultComparison.comparisons.map(({ portfolio, result }) => ({
    portfolioId: portfolio.portfolioId,
    resultId: result.resultId,
    currency: 'KRW',
    actualStartDate: result.actualStartDate,
    actualEndDate: result.actualEndDate,
    rebalanceDates:
      portfolio.rebalancing === 'QUARTERLY'
        ? ['2020-04-02', '2020-07-02', '2020-10-05']
        : [],
    points: mockResultGraph.points.map((point, index, points) => ({
      date: point.date,
      value:
        index === points.length - 1
          ? result.finalValue
          : Math.round(
              10_000_000 +
                (point.value - 10_000_000) *
                  (comparisonSwing[portfolio.portfolioId] ?? 1),
            ),
    })),
  }));

const executionResults = new Map([
  [mockExecutionResult.portfolioId, mockExecutionResult],
]);

/** 목 모드에서 실행한 결과. 결과 해석·튜터 목이 같은 결과로 응답한다. */
export function findMockExecutionResult(portfolioId: number) {
  return executionResults.get(portfolioId) ?? null;
}
const resultGraphs = new Map([
  [mockResultGraph.portfolioId, mockResultGraph],
  ...comparisonGraphs.map(
    (graph) => [graph.portfolioId, graph] as [number, ResultGraphResponse],
  ),
]);
let nextPortfolioId = 2;

export const mockResultIssues: ResultIssuesResponse = {
  portfolioId: 1,
  resultId: 1,
  issueDataVersion: 'fixture-handoff.v2',
  dataStatus: 'AVAILABLE',
  matchMode: 'DATE_OVERLAP',
  matchingPolicyVersion: 'SIZE_RANKED_V1',
  maxIssuesPerInterval: 3,
  coverage: {
    startDate: '2018-05-01',
    endDate: '2026-07-31',
    complete: false,
    note: '이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다.',
  },
  intervals: [
    {
      intervalId: 1,
      types: ['MDD', 'DOWN20'],
      startDate: '2020-02-19',
      endDate: '2020-03-23',
      coverageStatus: 'COVERED',
      issues: [
        {
          rank: 1,
          overlapDays: 13,
          issueId: 202003110001,
          title: 'WHO의 코로나19 팬데믹 선언',
          eventType: 'ECONOMIC_EPISODE',
          eventStartDate: '2020-03-11',
          eventEndDate: '2020-03-31',
          eventScope: 'MULTI_DAY',
          confirmedFacts: [
            '세계보건기구가 3월 11일 코로나19를 팬데믹으로 선언했다.',
          ],
          factSourceLinks: [
            {
              factIndex: 0,
              sources: [
                {
                  publisher: 'World Health Organization',
                  title:
                    "WHO Director-General's opening remarks at the media briefing on COVID-19 - 11 March 2020",
                  url: 'https://www.who.int/director-general/speeches/detail/who-director-general-s-opening-remarks-at-the-media-briefing-on-covid-19---11-march-2020',
                  publishedAt: '2020-03-11T00:00:00Z',
                  sourceType: 'OFFICIAL',
                },
              ],
            },
          ],
          macroVariables: ['RISK_OFF'],
          affectedIndustries: ['항공', '여행'],
          relatedAssets: ['STOCK', 'GOLD'],
          possibleImpactPaths: [
            {
              type: 'STOCK',
              text: '공급망 변화가 생산과 비용을 통해 주식에 영향을 줄 수 있습니다.',
            },
          ],
          uncertainties: ['봉쇄 조치의 범위와 기간은 확정되지 않았다.'],
          verification: {
            extractorVersion: 'v2.8',
            semanticReviewPassed: true,
          },
        },
        {
          rank: 2,
          overlapDays: 1,
          issueId: 202002040001,
          title: '현대차, 중국발 부품 공급 차질로 국내 생산 중단',
          eventType: 'ECONOMIC_EPISODE',
          eventStartDate: '2020-02-04',
          eventEndDate: '2020-02-04',
          eventScope: 'DAILY',
          confirmedFacts: [
            '현대차가 중국산 와이어링 하니스 공급 차질로 국내 공장 가동을 순차 중단했다.',
            '부품 공급 재개 시점은 기사 시점에 확정되지 않았다.',
          ],
          factSourceLinks: [
            {
              factIndex: 0,
              sources: [
                {
                  publisher: 'reuters.com',
                  title:
                    'Hyundai to suspend South Korea output as China virus disrupts parts supply',
                  url: 'https://www.reuters.com/article/example-hyundai-suspension',
                  publishedAt: '2020-02-04T02:10:00Z',
                  sourceType: 'PRESS',
                },
              ],
            },
            {
              factIndex: 1,
              sources: [
                {
                  publisher: 'reuters.com',
                  title:
                    'Hyundai to suspend South Korea output as China virus disrupts parts supply',
                  url: 'https://www.reuters.com/article/example-hyundai-suspension',
                  publishedAt: '2020-02-04T02:10:00Z',
                  sourceType: 'PRESS',
                },
              ],
            },
          ],
          macroVariables: ['SUPPLY_CHAIN', 'INDUSTRIAL_PRODUCTION'],
          affectedIndustries: [],
          relatedAssets: ['STOCK'],
          possibleImpactPaths: [
            {
              type: 'STOCK',
              text: '공급망 변화는 생산과 비용을 통해 주식에 영향을 줄 수 있습니다.',
            },
          ],
          uncertainties: [],
          verification: {
            extractorVersion: 'v2.10-pipeline.1',
            semanticReviewPassed: true,
          },
        },
      ],
    },
    {
      intervalId: 2,
      types: ['UP20'],
      startDate: '2020-03-23',
      endDate: '2020-04-20',
      coverageStatus: 'COVERED',
      issues: [],
    },
  ],
};

export async function handleRehearsalRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (
    request.method === 'GET' &&
    (url.pathname === '/api/result/load' ||
      url.pathname === '/api/result/graph')
  ) {
    const isGraph = url.pathname.endsWith('/graph');
    if (scenario === (isGraph ? 'result-graph-delay' : 'result-load-delay'))
      await new Promise((resolve) => setTimeout(resolve, 2000));
    if (scenario === (isGraph ? 'result-graph-error' : 'result-load-error'))
      return fail('INTERNAL_SERVER_ERROR', 500);
    const portfolioId = Number(url.searchParams.get('portfolioId'));
    if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) return fail();
    if (portfolioId === 403) return fail('PORTFOLIO_ACCESS_DENIED', 403);
    if (portfolioId === 404) return fail('RESULT_NOT_FOUND', 404);
    const result = (isGraph ? resultGraphs : executionResults).get(portfolioId);
    return result ? Response.json(result) : fail('RESULT_NOT_FOUND', 404);
  }
  if (request.method === 'GET' && url.pathname === '/api/result/comparison') {
    if (scenario === 'result-comparison-delay')
      await new Promise((resolve) => setTimeout(resolve, 2000));
    if (scenario === 'result-comparison-error')
      return fail('INTERNAL_SERVER_ERROR', 500);
    const portfolioId = Number(url.searchParams.get('portfolioId'));
    if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) return fail();
    if (portfolioId === 403) return fail('PORTFOLIO_ACCESS_DENIED', 403);
    if (!executionResults.has(portfolioId))
      return fail('PORTFOLIO_NOT_FOUND', 404);
    return Response.json({
      portfolioId,
      comparisons:
        scenario === 'result-comparison-empty'
          ? []
          : mockResultComparison.comparisons,
    });
  }
  if (request.method === 'PUT' && url.pathname === '/api/result/save') {
    const body: unknown = await request.json().catch(() => null);
    const { portfolioId, title } = (body ?? {}) as {
      portfolioId?: unknown;
      title?: unknown;
    };
    if (
      !Number.isSafeInteger(portfolioId) ||
      (portfolioId as number) <= 0 ||
      typeof title !== 'string' ||
      title.trim() === ''
    )
      return fail();
    if (portfolioId === 403) return fail('PORTFOLIO_ACCESS_DENIED', 403);
    if (portfolioId === 404) return fail('PORTFOLIO_NOT_FOUND', 404);
    if (savedPortfolios.has(portfolioId as number))
      return fail('PORTFOLIO_ALREADY_SAVED', 409);
    if (!executionResults.has(portfolioId as number))
      return fail('PORTFOLIO_NOT_FOUND', 404);
    savedPortfolios.add(portfolioId as number);
    return Response.json({
      portfolioId,
      title,
      isSaved: true,
      savedAt: '2026-09-04T15:30:00+09:00',
    });
  }
  if (request.method === 'GET' && url.pathname === '/api/result/issues') {
    if (scenario === 'result-delay')
      await new Promise((resolve) => setTimeout(resolve, 2000));
    if (scenario === 'result-error') return fail('INTERNAL_SERVER_ERROR', 500);
    const portfolioId = Number(url.searchParams.get('portfolioId'));
    if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) return fail();
    const execution = executionResults.get(portfolioId);
    if (!execution) return fail('RESULT_NOT_FOUND', 404);
    return Response.json({
      ...mockResultIssues,
      portfolioId,
      resultId: execution.resultId,
      intervals:
        execution.intervals.length > 0 ? mockResultIssues.intervals : [],
    });
  }
  if (request.method === 'GET' && /^\/api\/issues\/\d+$/.test(url.pathname)) {
    const issue = mockResultIssues.intervals[0]?.issues[0];
    const issueId = Number(url.pathname.split('/').at(-1));
    if (!issue || issue.issueId !== issueId)
      return fail('ISSUE_NOT_FOUND', 404);
    return Response.json({
      ...issue,
      issueDataVersion:
        url.searchParams.get('issueDataVersion') ??
        mockResultIssues.issueDataVersion,
      rank: undefined,
      overlapDays: undefined,
    });
  }
  const target =
    request.method === 'GET' && url.pathname === '/api/rehearsal/asset'
      ? 'asset'
      : request.method === 'POST' && url.pathname === '/api/rehearsal/backtest'
        ? 'backtest'
        : request.method === 'GET' && url.pathname === '/api/archive/list'
          ? 'archive-list'
          : request.method === 'GET' && url.pathname === '/api/archive/load'
            ? 'archive-load'
            : request.method === 'PUT' && url.pathname === '/api/archive/delete'
              ? 'archive-delete'
              : null;
  if (!target) return null;
  if (
    scenario === `rehearsal-${target}-delay` ||
    (target.startsWith('archive-') && scenario === 'rehearsal-archive-delay')
  )
    await new Promise((resolve) => setTimeout(resolve, 2000));
  if (
    scenario === `rehearsal-${target}-error` ||
    (target.startsWith('archive-') && scenario === 'rehearsal-archive-error')
  )
    return fail('INTERNAL_SERVER_ERROR', 500);
  if (target === 'backtest' && scenario?.startsWith('rehearsal-backtest-5')) {
    const status = Number(scenario.slice(-3));
    return fail('UPSTREAM_UNAVAILABLE', status);
  }
  if (target === 'archive-list')
    return Response.json(
      scenario === 'rehearsal-archive-empty'
        ? { portfolios: [] }
        : {
            portfolios: archiveList.portfolios.filter(
              (item) => !removedPortfolios.has(item.portfolioId),
            ),
          },
    );
  if (target === 'archive-delete') {
    const portfolioId = Number(url.searchParams.get('portfolioId'));
    if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) return fail();
    if (portfolioId === 403) return fail('PORTFOLIO_ACCESS_DENIED', 403);
    if (
      !archiveList.portfolios.some((item) => item.portfolioId === portfolioId)
    )
      return fail('PORTFOLIO_NOT_FOUND', 404);
    if (removedPortfolios.has(portfolioId))
      return fail('PORTFOLIO_NOT_SAVED', 409);
    removedPortfolios.add(portfolioId);
    return Response.json({ portfolioId, isSaved: false });
  }
  if (target === 'archive-load') {
    const portfolioId = url.searchParams.get('portfolioId');
    if (portfolioId === '403') return fail('PORTFOLIO_ACCESS_DENIED', 403);
    if (portfolioId === '404') return fail('PORTFOLIO_NOT_FOUND', 404);
    if (portfolioId === '409') return fail('PORTFOLIO_NOT_SAVED', 409);
    if (portfolioId !== String(archive.portfolioId)) return fail();
    return Response.json(archive);
  }
  if (target === 'asset') {
    const type = url.searchParams.get('type');
    const startDate = url.searchParams.get('startDate') ?? '';
    const endDate = url.searchParams.get('endDate') ?? '';
    if (
      (type !== 'ETF' && type !== 'STOCK') ||
      !isValidDate(startDate) ||
      !isValidDate(endDate) ||
      startDate > endDate
    )
      return fail();
    return Response.json(
      scenario === 'rehearsal-asset-empty'
        ? []
        : assets[type]
            .filter((asset) => asset.since <= startDate)
            // since는 목 내부의 선택 가능 판정용이라 응답에서 뺀다. 그 외는 그대로 내려준다
            .map(({ code, name, category, industry }) => ({
              code,
              name,
              category,
              industry,
            })),
    );
  }
  const body = (await request
    .json()
    .catch(() => null)) as BacktestRequest | null;
  if (!body || !Array.isArray(body.etf) || !Array.isArray(body.stocks))
    return fail();
  const amounts = [
    body.totalAmount,
    body.bondAmount,
    body.goldAmount,
    body.cashAmount,
    ...body.etf.map((a) => a?.amount),
    ...body.stocks.map((a) => a?.amount),
  ];
  if (
    amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0) ||
    [...body.etf, ...body.stocks].some(
      (a) => !a || typeof a.code !== 'string',
    ) ||
    typeof body.startDate !== 'string' ||
    typeof body.endDate !== 'string' ||
    // 서버는 목록 밖 정책 문자열을 역직렬화 단계에서 400으로 거절한다. 생략은 없음이다.
    (body.rebalancing !== undefined &&
      !REBALANCING_OPTIONS.some((option) => option.value === body.rebalancing))
  )
    return fail();
  const rebalancing: RebalancingPolicy = body.rebalancing ?? 'NONE';
  const rebalanceDates = mockRebalanceDates(
    body.startDate,
    body.endDate,
    rebalancing,
  );
  const toManwon = (amount: number) => String(amount / 10_000);
  const rows = (['ETF', 'STOCK'] as const).flatMap((type) =>
    (type === 'ETF' ? body.etf : body.stocks).map((a, i) => ({
      id: `${type}-${i}`,
      type,
      code: a.code,
      name: '',
      amountInput: toManwon(a.amount),
    })),
  );
  if (
    !validateForm({
      startDate: body.startDate,
      endDate: body.endDate,
      // 서버는 요청이 보낸 총액을 기준으로 합계 일치를 검사한다.
      fixedTotal: Number(toManwon(body.totalAmount)),
      bondAmount: toManwon(body.bondAmount),
      goldAmount: toManwon(body.goldAmount),
      cashAmount: toManwon(body.cashAmount),
      rows,
      rebalancing,
    }).valid
  )
    return fail();
  if (
    rows.some(
      (row) =>
        !assets[row.type].some(
          (a) => a.code === row.code && a.since <= body.startDate,
        ),
    )
  )
    return fail('ASSET_NOT_AVAILABLE_AT_START_DATE');
  // 목 결과는 실행 흐름 시연용이며 실제 시장 수익을 계산하지 않는다.
  const portfolioId = nextPortfolioId++;
  /*
   * 그래프는 거래일마다 값을 만든다. 시작·종료 두 점만 두면 확대도 구간 표시도
   * 확인할 수 없어 목으로 화면을 볼 수 없다.
   */
  const dailyPoints = mockDailyPoints(
    mockTradingDays(body.startDate, body.endDate),
    body.totalAmount,
  );
  const finalValue = dailyPoints.at(-1)?.value ?? body.totalAmount;
  const drawdown = mockMaxDrawdown(dailyPoints);
  const endAssetRatios: { type: AssetGroup; ratio: number }[] = [
    {
      type: 'STOCK',
      ratio:
        [...body.etf, ...body.stocks].reduce((sum, a) => sum + a.amount, 0) /
        body.totalAmount,
    },
    { type: 'BOND', ratio: body.bondAmount / body.totalAmount },
    { type: 'GOLD', ratio: body.goldAmount / body.totalAmount },
    { type: 'CASH', ratio: body.cashAmount / body.totalAmount },
  ];
  const holdingInputs = (['ETF', 'STOCK'] as const).flatMap((type) =>
    (type === 'ETF' ? body.etf : body.stocks).map((asset) => ({
      type,
      code: asset.code,
      name: assets[type].find((item) => item.code === asset.code)!.name,
      amount: asset.amount,
    })),
  );
  const result: ExecutionResultResponse = {
    portfolioId,
    resultId: portfolioId,
    portfolio: {
      totalAmount: body.totalAmount,
      startDate: body.startDate,
      endDate: body.endDate,
      assets: [
        ...holdingInputs,
        { type: 'BOND', amount: body.bondAmount },
        { type: 'GOLD', amount: body.goldAmount },
        { type: 'CASH', amount: body.cashAmount },
      ],
      rebalancing,
    },
    result: {
      actualStartDate: body.startDate,
      actualEndDate: body.endDate,
      finalValue,
      returnRate: finalValue / body.totalAmount - 1,
      maxDrawdown: drawdown.rate,
      rebalanceCount: rebalanceDates.length,
      // 시연용 근사: 실행마다 총액의 5%를 사고팔았다고 본다.
      rebalanceTurnover: Math.round(
        body.totalAmount * 0.05 * rebalanceDates.length,
      ),
      endAssetRatios,
      versions: {
        financialDataVersion: 'fixture-financial.v1',
        calculationPolicyVersion: 'calc-policy-v1.3',
        issueDataVersion: 'fixture-handoff.v2',
      },
    },
    intervals: mockIntervals(
      dailyPoints,
      endAssetRatios,
      holdingInputs,
      body.totalAmount,
    ),
    holdings: mockHoldings(
      holdingInputs,
      body.totalAmount,
      finalValue / body.totalAmount - 1,
    ),
  };
  executionResults.set(portfolioId, result);
  resultGraphs.set(portfolioId, {
    portfolioId,
    resultId: result.resultId,
    currency: 'KRW',
    actualStartDate: result.result.actualStartDate,
    actualEndDate: result.result.actualEndDate,
    points: dailyPoints,
    rebalanceDates,
  });
  return Response.json(result);
}

/** 주말만 걸러 낸 거래일. 목이라 공휴일과 휴장일은 따지지 않는다. */
function mockTradingDays(startDate: string, endDate: string) {
  const dates: string[] = [];
  const day = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (day <= end) {
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6)
      dates.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

/**
 * 시연용 일별 평가금액. 난수를 쓰지 않아 같은 설정이면 늘 같은 그래프가 나온다.
 * 큰 파동 위에 잔파동을 얹어 하락 구간과 상승 구간이 한 번씩 생기게 했다.
 */
function mockDailyPoints(dates: string[], totalAmount: number) {
  const last = Math.max(dates.length - 1, 1);
  return dates.map((date, index) => {
    const progress = index / last;
    const trend = 1 + 0.9 * progress;
    const swing = Math.sin(progress * Math.PI * 2.3) * 0.12;
    const ripple = Math.sin(index / 7) * 0.012;
    return { date, value: Math.round(totalAmount * (trend + swing + ripple)) };
  });
}

/** 최대 낙폭 구간. 고점을 따라가며 가장 깊게 떨어진 구간을 찾는다. */
function mockMaxDrawdown(points: { date: string; value: number }[]) {
  let peak = points[0]!;
  let worst = { from: points[0]!, to: points[0]!, rate: 0 };
  points.forEach((point) => {
    if (point.value > peak.value) peak = point;
    const rate = point.value / peak.value - 1;
    if (rate < worst.rate) worst = { from: peak, to: point, rate };
  });
  return worst;
}

/**
 * 시연용 주요 변동 구간. 실제 엔진처럼 20거래일 최대 변동을 찾지 않고,
 * 최대 낙폭 구간을 기준으로 겹치는 하락 구간과 뒤쪽 상승 구간을 하나씩 만든다.
 * 하락 두 구간은 시작이 가까워 화면에서 번호 배지가 겹치는 경우를 함께 볼 수 있다.
 */
function mockIntervals(
  points: { date: string; value: number }[],
  ratios: { type: AssetGroup; ratio: number }[],
  holdingInputs: HoldingInput[],
  totalAmount: number,
): ExecutionResultResponse['intervals'] {
  if (points.length < 40) return [];
  const drawdown = mockMaxDrawdown(points);
  const at = (index: number) =>
    points[Math.min(Math.max(index, 0), points.length - 1)]!;
  const mddFrom = points.findIndex(
    (point) => point.date === drawdown.from.date,
  );
  const mddTo = points.findIndex((point) => point.date === drawdown.to.date);
  const rangeRate = (from: number, to: number) =>
    at(to).value / at(from).value - 1;
  const assetsOf = (rate: number) =>
    ratios.map((asset) => ({
      type: asset.type,
      ratio: asset.ratio,
      returnRate: rate,
      contribution: rate * asset.ratio,
    }));
  const upFrom = points.length - 45;
  const upTo = points.length - 25;
  return [
    {
      intervalId: 1,
      types: ['MDD'],
      startDate: at(mddFrom).date,
      endDate: at(mddTo).date,
      returnRate: drawdown.rate,
      assets: assetsOf(drawdown.rate),
      holdings: mockHoldings(holdingInputs, totalAmount, drawdown.rate),
    },
    {
      intervalId: 2,
      types: ['DOWN20'],
      startDate: at(mddFrom + 3).date,
      endDate: at(mddFrom + 23).date,
      returnRate: rangeRate(mddFrom + 3, mddFrom + 23),
      assets: assetsOf(rangeRate(mddFrom + 3, mddFrom + 23)),
      holdings: mockHoldings(
        holdingInputs,
        totalAmount,
        rangeRate(mddFrom + 3, mddFrom + 23),
      ),
    },
    {
      intervalId: 3,
      types: ['UP20'],
      startDate: at(upFrom).date,
      endDate: at(upTo).date,
      returnRate: rangeRate(upFrom, upTo),
      assets: assetsOf(rangeRate(upFrom, upTo)),
      holdings: mockHoldings(
        holdingInputs,
        totalAmount,
        rangeRate(upFrom, upTo),
      ),
    },
  ];
}

interface HoldingInput {
  type: AssetType;
  code: string;
  name: string;
  amount: number;
}

/**
 * 시연용 종목 분해. 담은 순서에 따라 수익률을 벌려(배율 0.2~1.8) 종목마다 다르게 보이게 하되,
 * 금액 가중 평균이 주식 자산군 수익률(rate)과 같아 기여 합이 STOCK 기여와 맞는다.
 */
function mockHoldings(
  items: HoldingInput[],
  totalAmount: number,
  rate: number,
): HoldingContribution[] {
  const stockTotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (stockTotal === 0) return [];
  const center = items.reduce(
    (sum, item, index) => sum + (item.amount / stockTotal) * index,
    0,
  );
  const spread = Math.max(items.length - 1, 1);
  return items
    .filter((item) => item.amount > 0)
    .map((item) => {
      const index = items.indexOf(item);
      const returnRate = rate * (1 + (0.8 * (index - center)) / spread);
      const ratio = item.amount / totalAmount;
      return {
        type: item.type,
        code: item.code,
        name: item.name,
        ratio,
        returnRate,
        contribution: ratio * returnRate,
      };
    });
}

/**
 * 리밸런싱 실행일 근사(계산 정책 v1.3 §4-2): 시작일 + k×주기(개월), 종료일 미만.
 * 실제 엔진은 그 날 이상인 첫 거래일로 맞추지만 목은 달력일 그대로 쓴다.
 */
function mockRebalanceDates(
  startDate: string,
  endDate: string,
  rebalancing: RebalancingPolicy,
) {
  const months =
    rebalancing === 'QUARTERLY' ? 3 : rebalancing === 'ANNUAL' ? 12 : 0;
  if (months === 0) return [];
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00Z`);
  for (let k = 1; ; k += 1) {
    const target = new Date(start);
    target.setUTCMonth(start.getUTCMonth() + k * months);
    const iso = target.toISOString().slice(0, 10);
    if (iso >= endDate) break;
    dates.push(iso);
  }
  return dates;
}
