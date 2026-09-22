import { describe, expect, it, vi } from 'vitest';
import { handleRehearsalRequest } from './rehearsal';
const query = (startDate = '2020-01-01', endDate = '2025-01-01') =>
  new Request(
    `http://localhost/api/rehearsal/asset?type=STOCK&startDate=${startDate}&endDate=${endDate}`,
  );
describe('전략 실험실 목 API', () => {
  it('리밸런싱은 생략하면 없음이고 목록 밖 값은 400이다', async () => {
    const post = (value: unknown) =>
      new Request('http://localhost/api/rehearsal/backtest', {
        method: 'POST',
        body: JSON.stringify(value),
      });
    const base = {
      totalAmount: 10_000_000,
      startDate: '2020-01-01',
      endDate: '2022-01-01',
      etf: [{ code: '069500', amount: 4_000_000 }],
      stocks: [],
      bondAmount: 3_000_000,
      goldAmount: 2_000_000,
      cashAmount: 1_000_000,
    };
    const none = await (await handleRehearsalRequest(post(base), null))!.json();
    expect(none.portfolio.rebalancing).toBe('NONE');
    expect(none.result.rebalanceCount).toBe(0);

    const annual = await (await handleRehearsalRequest(
      post({ ...base, rebalancing: 'ANNUAL' }),
      null,
    ))!.json();
    expect(annual.portfolio.rebalancing).toBe('ANNUAL');
    // 2020-01-01 시작·2022-01-01 종료: 2021-01-01 한 번(종료일 당일은 제외)
    expect(annual.result.rebalanceCount).toBe(1);
    const graph = await (await handleRehearsalRequest(
      new Request(
        `http://localhost/api/result/graph?portfolioId=${annual.portfolioId}`,
      ),
      null,
    ))!.json();
    expect(graph.rebalanceDates).toEqual(['2021-01-01']);

    expect(
      (await handleRehearsalRequest(
        post({ ...base, rebalancing: 'WEEKLY' }),
        null,
      ))!.status,
    ).toBe(400);
  });
  it('분석 기간에 따라 종목이 달라진다', async () => {
    expect(
      await (await handleRehearsalRequest(query(), null))!.json(),
    ).toHaveLength(1);
    expect(
      await (await handleRehearsalRequest(query('2022-01-01'), null))!.json(),
    ).toHaveLength(2);
  });
  it('빈 목록과 오류를 구분한다', async () => {
    expect(
      await (await handleRehearsalRequest(
        query(),
        'rehearsal-asset-empty',
      ))!.json(),
    ).toEqual([]);
    expect(
      (await handleRehearsalRequest(query(), 'rehearsal-asset-error'))!.status,
    ).toBe(500);
    expect(
      (await handleRehearsalRequest(query('2020-02-30'), null))!.status,
    ).toBe(400);
    expect(
      (await handleRehearsalRequest(query('2025-01-01', '2020-01-01'), null))!
        .status,
    ).toBe(400);
    expect(
      (await handleRehearsalRequest(
        new Request(
          'http://localhost/api/rehearsal/asset?type=STOCK&startDate=2020-01-01',
        ),
        null,
      ))!.status,
    ).toBe(400);
  });
  it('지연 응답을 재현한다', async () => {
    vi.useFakeTimers();
    try {
      const response = handleRehearsalRequest(query(), 'rehearsal-asset-delay');
      await vi.advanceTimersByTimeAsync(2000);
      expect((await response)!.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
  it('입력한 포트폴리오로 실행하고 합계 불일치를 거절한다', async () => {
    const body = {
      totalAmount: 100000,
      startDate: '2020-01-01',
      endDate: '2025-01-01',
      etf: [],
      stocks: [],
      bondAmount: 0,
      goldAmount: 0,
      cashAmount: 100000,
    };
    const post = (value: unknown) =>
      new Request('http://localhost/api/rehearsal/backtest', {
        method: 'POST',
        body: JSON.stringify(value),
      });
    const execution = await (await handleRehearsalRequest(
      post(body),
      null,
    ))!.json();
    expect(execution).toMatchObject({
      portfolioId: expect.any(Number),
      portfolio: { totalAmount: 100000 },
    });
    const result = await handleRehearsalRequest(
      new Request(
        `http://localhost/api/result/load?portfolioId=${execution.portfolioId}`,
      ),
      null,
    );
    const graph = await handleRehearsalRequest(
      new Request(
        `http://localhost/api/result/graph?portfolioId=${execution.portfolioId}`,
      ),
      null,
    );
    expect(await result!.json()).toEqual(execution);
    const graphJson = (await graph!.json()) as {
      points: { date: string; value: number }[];
    };
    expect(graphJson).toMatchObject({
      portfolioId: execution.portfolioId,
      resultId: execution.resultId,
      actualStartDate: body.startDate,
      actualEndDate: body.endDate,
    });
    // 거래일마다 값을 만든다. 시작·종료 두 점만 두면 목으로 확대와 구간 표시를 볼 수 없다.
    expect(graphJson.points.length).toBeGreaterThan(1_000);
    expect(graphJson.points[0]).toEqual({
      date: body.startDate,
      value: body.totalAmount,
    });
    expect(graphJson.points.at(-1)?.date).toBe(body.endDate);
    expect(
      (await handleRehearsalRequest(post({ ...body, cashAmount: 1 }), null))!
        .status,
    ).toBe(400);
  });
  it('결과와 그래프를 URL의 포트폴리오 ID로 복원한다', async () => {
    const result = await handleRehearsalRequest(
      new Request('http://localhost/api/result/load?portfolioId=1'),
      null,
    );
    const graph = await handleRehearsalRequest(
      new Request('http://localhost/api/result/graph?portfolioId=1'),
      null,
    );
    expect(await result!.json()).toMatchObject({
      portfolioId: 1,
      result: { finalValue: 11_000_000 },
    });
    expect(await graph!.json()).toMatchObject({
      portfolioId: 1,
      currency: 'KRW',
      points: expect.arrayContaining([
        { date: '2020-12-30', value: 11_000_000 },
      ]),
    });
  });
  it('결과 조회 오류와 그래프 조회 오류를 독립적으로 재현한다', async () => {
    expect(
      (await handleRehearsalRequest(
        new Request('http://localhost/api/result/load?portfolioId=1'),
        'result-load-error',
      ))!.status,
    ).toBe(500);
    expect(
      (await handleRehearsalRequest(
        new Request('http://localhost/api/result/graph?portfolioId=1'),
        'result-graph-error',
      ))!.status,
    ).toBe(500);
    expect(
      (await handleRehearsalRequest(
        new Request('http://localhost/api/result/load?portfolioId=404'),
        null,
      ))!.status,
    ).toBe(404);
  });
  it('목 실행 결과에 개별 종목의 원 단위 금액을 유지한다', async () => {
    const response = await handleRehearsalRequest(
      new Request('http://localhost/api/rehearsal/backtest', {
        method: 'POST',
        body: JSON.stringify({
          totalAmount: 100_000,
          startDate: '2020-01-01',
          endDate: '2025-01-01',
          etf: [],
          stocks: [{ code: '005930', amount: 50_000 }],
          bondAmount: 0,
          goldAmount: 0,
          cashAmount: 50_000,
        }),
      }),
      null,
    );
    const result = (await response!.json()) as {
      portfolio: { assets: unknown[] };
    };
    expect(result.portfolio.assets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'STOCK',
          code: '005930',
          amount: 50_000,
        }),
      ]),
    );
  });
  it('보관함 목록과 설정을 API 명세 구조로 반환한다', async () => {
    const list = await handleRehearsalRequest(
      new Request('http://localhost/api/archive/list'),
      null,
    );
    expect(await list!.json()).toMatchObject({
      portfolios: [
        { portfolioId: 11, title: '안정형 전략' },
        { portfolioId: 12, title: '금 늘린 방어형' },
      ],
    });
    const load = await handleRehearsalRequest(
      new Request('http://localhost/api/archive/load?portfolioId=11'),
      null,
    );
    expect(await load!.json()).toMatchObject({
      totalAmount: 10_000_000,
      assets: expect.arrayContaining([
        { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 2_000_000 },
      ]),
    });
  });
  it('보관함 빈 목록과 접근 오류를 재현한다', async () => {
    const empty = await handleRehearsalRequest(
      new Request('http://localhost/api/archive/list'),
      'rehearsal-archive-empty',
    );
    expect(await empty!.json()).toEqual({ portfolios: [] });
    for (const status of [403, 404, 409]) {
      const response = await handleRehearsalRequest(
        new Request(`http://localhost/api/archive/load?portfolioId=${status}`),
        null,
      );
      expect(response!.status).toBe(status);
    }
  });
  it('보관함 지연과 오류를 재현한다', async () => {
    vi.useFakeTimers();
    try {
      const delayed = handleRehearsalRequest(
        new Request('http://localhost/api/archive/list'),
        'rehearsal-archive-delay',
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect((await delayed)!.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(
      (await handleRehearsalRequest(
        new Request('http://localhost/api/archive/list'),
        'rehearsal-archive-error',
      ))!.status,
    ).toBe(500);
  });
  it.each([502, 503, 504])(
    '백테스트 게이트웨이 오류 %s를 재현한다',
    async (status) => {
      const response = await handleRehearsalRequest(
        new Request('http://localhost/api/rehearsal/backtest', {
          method: 'POST',
        }),
        `rehearsal-backtest-${status}` as
          | 'rehearsal-backtest-502'
          | 'rehearsal-backtest-503'
          | 'rehearsal-backtest-504',
      );
      expect(response!.status).toBe(status);
    },
  );
});

describe('전략 저장 목 API', () => {
  const save = (body: unknown) =>
    handleRehearsalRequest(
      new Request('http://localhost/api/result/save', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
      null,
    );

  it('저장에 성공하고 같은 Portfolio의 재저장은 409로 막는다', async () => {
    const first = (await save({ portfolioId: 1, title: '안정형 전략' }))!;
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      portfolioId: 1,
      title: '안정형 전략',
      isSaved: true,
    });
    expect((await save({ portfolioId: 1, title: '안정형 전략' }))!.status).toBe(
      409,
    );
  });

  it('전략명이 비면 400, 없는 Portfolio는 404다', async () => {
    expect((await save({ portfolioId: 999, title: '   ' }))!.status).toBe(400);
    expect((await save({ portfolioId: 999, title: '전략' }))!.status).toBe(404);
    expect((await save({ portfolioId: 403, title: '전략' }))!.status).toBe(403);
  });
});

describe('보관함 삭제 목 API', () => {
  const remove = (portfolioId: number) =>
    handleRehearsalRequest(
      new Request(
        `http://localhost/api/archive/delete?portfolioId=${portfolioId}`,
        { method: 'PUT' },
      ),
      null,
    );

  it('삭제하면 목록에서 빠지고 재삭제는 409다', async () => {
    const first = (await remove(12))!;
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ portfolioId: 12, isSaved: false });
    const list = await handleRehearsalRequest(
      new Request('http://localhost/api/archive/list'),
      null,
    );
    expect(await list!.json()).toEqual({
      portfolios: [expect.objectContaining({ portfolioId: 11 })],
    });
    expect((await remove(12))!.status).toBe(409);
  });

  it('없는 Portfolio는 404, 남의 Portfolio는 403, 잘못된 ID는 400이다', async () => {
    expect((await remove(999))!.status).toBe(404);
    expect((await remove(403))!.status).toBe(403);
    expect((await remove(Number.NaN))!.status).toBe(400);
  });
});
