import { describe, expect, it, vi } from 'vitest';
import { handleRehearsalRequest } from './rehearsal';
const query = (date = '2020-01-01') =>
  new Request(
    `http://localhost/api/rehearsal/asset?type=STOCK&startDate=${date}`,
  );
describe('리허설 목 API', () => {
  it('시작일에 따라 종목이 달라진다', async () => {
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
    expect(
      await (await handleRehearsalRequest(post(body), null))!.json(),
    ).toMatchObject({ portfolioId: 1, portfolio: { totalAmount: 100000 } });
    expect(
      (await handleRehearsalRequest(post({ ...body, cashAmount: 1 }), null))!
        .status,
    ).toBe(400);
  });
  it('보관함 목록과 설정을 API 명세 구조로 반환한다', async () => {
    const list = await handleRehearsalRequest(
      new Request('http://localhost/api/archive/list'),
      null,
    );
    expect(await list!.json()).toMatchObject({
      portfolios: [{ portfolioId: 11, title: '안정형 전략' }],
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
