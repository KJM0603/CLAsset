import { describe, expect, it, vi } from 'vitest';
import type { ResultInterpretationResponse } from '@/features/interpretation/types';
import { handleMockRequest } from '@/mocks/handlers';
import { mockResultInterpretation } from './interpretation';
import { handleRehearsalRequest, mockExecutionResult } from './rehearsal';

const get = (portfolioId: number | string, pageSearch = '') =>
  handleMockRequest(
    new Request(
      `http://localhost/api/result/interpretation?portfolioId=${portfolioId}`,
    ),
    pageSearch,
  );

describe('결과 해석 목 API', () => {
  it('구간 ID와 값이 목 실행 결과와 같은 해석 묶음을 준다', async () => {
    const response = await get(1);
    const pack = (await response!.json()) as ResultInterpretationResponse;

    expect(pack).toEqual(mockResultInterpretation);
    expect(pack.intervals.map((scope) => scope.intervalId)).toEqual(
      mockExecutionResult.intervals.map((interval) => interval.intervalId),
    );
    expect(pack.intervals.map((scope) => scope.scopeId)).toEqual(['I1', 'I2']);
    expect(pack.capabilities.tutorAvailable).toBe(true);
    const overviewReturn = pack.overview.facts.find(
      (fact) => fact.id === 'P.RETURN',
    );
    expect(overviewReturn?.value).toBe(mockExecutionResult.result.returnRate);
    // 전체 기간 자산군 기여의 합은 누적 수익률과 같다.
    const contribution = pack.overview.facts
      .filter((fact) => fact.kind === 'ASSET_CONTRIBUTION')
      .reduce((sum, fact) => sum + fact.value, 0);
    expect(contribution).toBeCloseTo(mockExecutionResult.result.returnRate, 6);
    for (const scope of [pack.overview, ...pack.intervals]) {
      expect(scope.question.choices.map((choice) => choice.id)).toEqual([
        'EXPECTED',
        'BIGGER_THAN_EXPECTED',
        'UNEXPECTED',
        'DONT_KNOW',
        'EXPLAIN_FIRST',
      ]);
      const factIds = new Set(scope.facts.map((fact) => fact.id));
      expect(factIds.has(scope.keyFactId)).toBe(true);
      for (const explanation of scope.explanations) {
        for (const id of explanation.reasonFactIds) {
          expect(factIds.has(id)).toBe(true);
        }
      }
    }
  });

  it('전략 실험실에서 새로 실행한 결과도 해석한다', async () => {
    const execution = (await (await handleRehearsalRequest(
      new Request('http://localhost/api/rehearsal/backtest', {
        method: 'POST',
        body: JSON.stringify({
          totalAmount: 100_000,
          startDate: '2020-01-01',
          endDate: '2025-01-01',
          etf: [],
          stocks: [],
          bondAmount: 0,
          goldAmount: 0,
          cashAmount: 100_000,
        }),
      }),
      null,
    ))!.json()) as { portfolioId: number };

    const pack = (await (await get(
      execution.portfolioId,
    ))!.json()) as ResultInterpretationResponse;

    expect(pack.portfolioId).toBe(execution.portfolioId);
    // 실행 결과가 주요 변동 구간 셋을 만들므로 구간별 해석도 셋이 돌아온다.
    expect(pack.intervals.map((item) => item.intervalId)).toEqual([1, 2, 3]);
    // 수익률·낙폭에 더해 자산별 기여도까지 생기므로 설명이 하나 늘어난다.
    expect(pack.overview.explanations.map((item) => item.conceptId)).toEqual([
      'C.RETURN_VS_MDD',
      'C.CONTRIBUTION',
    ]);
  });

  it('잘못된 ID, 남의 결과, 없는 결과를 구분한다', async () => {
    expect((await get('abc'))!.status).toBe(400);
    expect((await get(0))!.status).toBe(400);
    expect((await get(403))!.status).toBe(403);
    expect((await get(9999))!.status).toBe(404);
  });

  it('지연과 오류 시나리오를 재현한다', async () => {
    expect(
      (await get(1, '?mockScenario=result-interpretation-error'))!.status,
    ).toBe(500);
    vi.useFakeTimers();
    try {
      const delayed = get(1, '?mockScenario=result-interpretation-delay');
      await vi.advanceTimersByTimeAsync(2000);
      expect((await delayed)!.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
