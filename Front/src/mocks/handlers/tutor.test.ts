import { describe, expect, it, vi } from 'vitest';
import type { TutorTurnResponse } from '@/features/tutor/types';
import { handleMockRequest } from '@/mocks/handlers';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';

const post = (body: unknown, pageSearch = '') =>
  handleMockRequest(
    new Request('http://localhost/api/tutor/turns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    pageSearch,
  );

async function turn(body: unknown, pageSearch = '') {
  const response = await post(body, pageSearch);
  expect(response!.status).toBe(200);
  return (await response!.json()) as TutorTurnResponse;
}

const base = { portfolioId: 1, scopeId: 'I1', prior: [] };

/** 목 튜터는 그 구간에 맞춰진 목 경제 이슈를 모두 가리킨다. */
const intervalIssueIds = (intervalId: number) =>
  mockResultIssues.intervals
    .find((interval) => interval.intervalId === intervalId)!
    .issues.map((issue) => issue.issueId);

describe('AI 튜터 목 API', () => {
  it('예상 → 확인 → 정리 → 자유 질문 순서로 대화를 이어 간다', async () => {
    const first = await turn({
      ...base,
      questionId: 'Q.EXPECTATION',
      choiceId: 'DONT_KNOW',
    });
    expect(first).toMatchObject({
      source: 'LLM',
      scopeId: 'I1',
      factIds: ['I1.RETURN'],
      issueIds: intervalIssueIds(1),
      explanation: { conceptIds: ['C.MDD_DEFINITION'] },
      next: { id: 'Q.CHECK' },
    });
    // 잘 모르겠어요는 쉬운 설명으로 답한다.
    expect(first.explanation.body).toContain('가장 높았던 때와');

    const check = await turn({
      ...base,
      questionId: 'Q.CHECK',
      message: '분산이 도움이 됐어요',
    });
    expect(check.next?.id).toBe('Q.SUMMARY');

    const summary = await turn({
      ...base,
      questionId: 'Q.SUMMARY',
      message: '주식 비중이 커서 많이 떨어졌어요',
    });
    expect(summary.next?.id).toBe('Q.FREE');
    expect(summary.explanation.body).toContain('{{I1.RETURN}}');

    const free = await turn({
      ...base,
      questionId: 'Q.FREE',
      message: '기여도는 어떻게 읽어요?',
    });
    expect(free.next?.id).toBe('Q.FREE');
    expect(free.explanation.conceptIds).toEqual(['C.CONTRIBUTION']);
  });

  it('조언 요청은 AI 답 대신 학습 안내로 돌린다', async () => {
    const redirect = await turn({
      ...base,
      scopeId: 'P',
      questionId: 'Q.FREE',
      message: '삼성전자 사도 돼요?',
    });

    expect(redirect).toMatchObject({
      source: 'TEMPLATE_REDIRECT',
      factIds: ['P.RETURN'],
      explanation: { conceptIds: [], misconceptionIds: [] },
    });
  });

  it('원인을 짐작하면 안내를 붙이고 없는 지표를 말하면 오해 카드를 붙인다', async () => {
    const causal = await turn({
      ...base,
      questionId: 'Q.EXPECTATION',
      message: '금리가 올라서 떨어진 거죠?',
    });
    expect(causal.notice).toBe(
      '이 결과만으로 원인이라고 확인할 수는 없어요. 가능한 설명 중 하나로 함께 살펴봐요.',
    );

    const volatility = await turn({
      ...base,
      scopeId: 'P',
      questionId: 'Q.FREE',
      message: '낙폭이 작으면 변동성이 작은 건가요?',
    });
    expect(volatility.explanation.misconceptionIds).toContain(
      'M.SMALL_MDD_LOW_VOLATILITY',
    );
  });

  it('tutor-fallback 시나리오는 준비된 설명을 200으로 준다', async () => {
    const fallback = await turn(
      { ...base, questionId: 'Q.EXPECTATION', choiceId: 'EXPECTED' },
      '?mockScenario=tutor-fallback',
    );

    expect(fallback).toMatchObject({
      source: 'TEMPLATE_FALLBACK',
      factIds: ['I1.RETURN'],
      explanation: {
        feedback: '지금은 AI 설명을 만들지 못해 준비된 설명으로 안내할게요.',
        conceptIds: ['C.MDD_DEFINITION'],
      },
      next: { id: 'Q.CHECK' },
    });
  });

  it.each([
    ['tutor-disabled', 404, 'TUTOR_DISABLED'],
    ['tutor-rate-limited', 429, 'TUTOR_RATE_LIMITED'],
    ['tutor-busy', 503, 'TUTOR_BUSY'],
  ])('%s 시나리오는 %s 오류를 준다', async (scenario, status, code) => {
    const response = await post(
      { ...base, questionId: 'Q.FREE', message: '질문' },
      `?mockScenario=${scenario}`,
    );

    expect(response!.status).toBe(status);
    expect(await response!.json()).toMatchObject({ status, code });
  });

  it('서버와 같은 조건으로 잘못된 요청을 거절한다', async () => {
    const invalid = [
      { ...base, questionId: 'Q.CHECK', choiceId: 'DONT_KNOW' },
      { ...base, questionId: 'Q.EXPECTATION' },
      { ...base, questionId: 'Q.FREE', message: '가'.repeat(501) },
      { ...base, scopeId: 'I4', questionId: 'Q.FREE', message: '질문' },
      { ...base, scopeId: 'I3', questionId: 'Q.FREE', message: '질문' },
      { ...base, questionId: 'Q.UNKNOWN', message: '질문' },
      { ...base, questionId: 'Q.EXPECTATION', choiceId: 'UNKNOWN' },
      {
        ...base,
        questionId: 'Q.FREE',
        message: '질문',
        prior: [{}, {}, {}],
      },
    ];
    for (const body of invalid) {
      expect((await post(body))!.status).toBe(400);
    }
    expect(
      (await post({
        ...base,
        portfolioId: 9999,
        questionId: 'Q.FREE',
        message: '질문',
      }))!.status,
    ).toBe(404);
  });

  it('지연 시나리오를 재현한다', async () => {
    vi.useFakeTimers();
    try {
      const delayed = post(
        { ...base, questionId: 'Q.FREE', message: '질문' },
        '?mockScenario=tutor-delay',
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect((await delayed)!.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
