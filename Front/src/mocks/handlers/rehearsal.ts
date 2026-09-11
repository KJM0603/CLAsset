import type {
  AssetResponse,
  AssetType,
  ArchiveListResponse,
  ArchiveLoadResponse,
  BacktestRequest,
  ExecutionResultResponse,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';
import { isValidDate, validateForm } from '@/features/rehearsal/rehearsalForm';
import type { MockScenario } from '@/mocks/scenario';

const assets: Record<AssetType, Array<AssetResponse & { since: string }>> = {
  ETF: [
    { code: '069500', name: 'KODEX 200', since: '2002-10-14' },
    { code: '102110', name: 'TIGER 200', since: '2008-04-03' },
  ],
  STOCK: [
    { code: '005930', name: '삼성전자', since: '1975-06-11' },
    { code: '323410', name: '카카오뱅크', since: '2021-08-06' },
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
  ],
};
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

export const mockResultIssues: ResultIssuesResponse = {
  portfolioId: 1,
  resultId: 1,
  issueDataVersion: 'fixture-handoff.v2',
  dataStatus: 'AVAILABLE',
  matchMode: 'DATE_OVERLAP',
  matchingPolicyVersion: 'DATE_OVERLAP_V1',
  maxIssuesPerInterval: 3,
  coverage: {
    startDate: '2020-01-01',
    endDate: '2025-12-31',
    complete: false,
    note: '이 데이터셋은 기간 내 모든 경제 이슈를 보장하지 않습니다.',
  },
  intervals: [
    {
      intervalId: 1,
      types: ['MDD'],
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
      ],
    },
  ],
};

export async function handleRehearsalRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/api/result/issues') {
    if (scenario === 'result-delay')
      await new Promise((resolve) => setTimeout(resolve, 2000));
    if (scenario === 'result-error') return fail('INTERNAL_SERVER_ERROR', 500);
    const portfolioId = Number(url.searchParams.get('portfolioId'));
    if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) return fail();
    return Response.json({ ...mockResultIssues, portfolioId });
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
      scenario === 'rehearsal-archive-empty' ? { portfolios: [] } : archiveList,
    );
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
    if ((type !== 'ETF' && type !== 'STOCK') || !isValidDate(startDate))
      return fail();
    return Response.json(
      scenario === 'rehearsal-asset-empty'
        ? []
        : assets[type]
            .filter((asset) => asset.since <= startDate)
            .map(({ code, name }) => ({ code, name })),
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
    typeof body.endDate !== 'string'
  )
    return fail();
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
      totalAmount: toManwon(body.totalAmount),
      bondAmount: toManwon(body.bondAmount),
      goldAmount: toManwon(body.goldAmount),
      cashAmount: toManwon(body.cashAmount),
      rows,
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
  const result: ExecutionResultResponse = {
    portfolioId: 1,
    resultId: 1,
    portfolio: {
      totalAmount: body.totalAmount,
      startDate: body.startDate,
      endDate: body.endDate,
      assets: [
        ...rows.map((row) => ({
          type: row.type,
          code: row.code,
          name: assets[row.type].find((a) => a.code === row.code)!.name,
          amount: Number(row.amountInput),
        })),
        { type: 'BOND', amount: body.bondAmount },
        { type: 'GOLD', amount: body.goldAmount },
        { type: 'CASH', amount: body.cashAmount },
      ],
    },
    result: {
      actualStartDate: body.startDate,
      actualEndDate: body.endDate,
      finalValue: body.totalAmount,
      returnRate: 0,
      maxDrawdown: 0,
      endAssetRatios: [
        {
          type: 'STOCK',
          ratio:
            [...body.etf, ...body.stocks].reduce(
              (sum, a) => sum + a.amount,
              0,
            ) / body.totalAmount,
        },
        { type: 'BOND', ratio: body.bondAmount / body.totalAmount },
        { type: 'GOLD', ratio: body.goldAmount / body.totalAmount },
        { type: 'CASH', ratio: body.cashAmount / body.totalAmount },
      ],
    },
    intervals: [],
  };
  return Response.json(result);
}
