import { afterEach, expect, it, vi } from 'vitest';
import {
  calculateChapter2Allocation,
  completeChapter,
  getChapter1Content,
  getChapter2Situations,
  getLearningProgress,
  getLearningStatus,
  saveLearningProgress,
  saveLearningResponse,
} from './api';
import { handleMockRequest } from '@/mocks/handlers';
import { mockLearningContent } from '@/mocks/data/learning';

afterEach(() => vi.unstubAllGlobals());
function stubFetch() {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const response = await handleMockRequest(
      new Request(`http://localhost${path}`, init),
      '',
    );
    if (!response) throw new Error('mock route missing');
    return response;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
it('실제 요청 함수가 Chapter 1 mock endpoint와 동일한 계약을 사용한다', async () => {
  const fetch = stubFetch();
  const controller = new AbortController();
  expect(await getChapter1Content(controller.signal)).toMatchObject(
    mockLearningContent,
  );
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/1',
    expect.objectContaining({ signal: controller.signal }),
  );
});
it('학습 진도 저장 후 조회하면 저장한 위치를 돌려준다', async () => {
  const fetch = stubFetch();
  const saved = { chapterId: 1, bundleId: 'C1-B03', pageId: 'C1-12' };
  expect(await saveLearningProgress(saved)).toBeUndefined();
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/progress',
    expect.objectContaining({ method: 'PUT' }),
  );
  expect(await getLearningProgress()).toEqual(saved);
});
it('확인 문제 답안 저장은 elementId를 경로에 넣어 PUT으로 보낸다', async () => {
  const fetch = stubFetch();
  expect(
    await saveLearningResponse(1, 'C1-04-Q01', {
      type: 'QUIZ',
      selectedOptionId: 'C1-04-Q01-O1',
    }),
  ).toMatchObject({
    elementId: 'C1-04-Q01',
    selectedOptionId: 'C1-04-Q01-O1',
  });
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/1/responses/C1-04-Q01',
    expect.objectContaining({ method: 'PUT' }),
  );
});
it('Chapter 수료는 본문 없이 POST로 보내고 수료 결과를 받는다', async () => {
  const fetch = stubFetch();
  expect(await completeChapter(1)).toEqual({ chapterId: 1, completed: true });
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/1/complete',
    expect.objectContaining({ method: 'POST' }),
  );
});

it('Chapter 2 상황 목록은 단계 순서대로 조건과 영향 경로를 준다', async () => {
  const fetch = stubFetch();
  const situations = await getChapter2Situations();
  expect(situations.map((situation) => situation.stage)).toEqual([1, 2, 3, 4]);
  expect(situations[0]).toMatchObject({
    code: 'RATE_UP',
    title: '금리가 오른 시장',
  });
  expect(situations[0].influencePaths.length).toBeGreaterThan(0);
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/2/situations',
    expect.anything(),
  );
});

it('Chapter 2 배분 계산은 상황 코드와 비중을 보내고 내 배분과 비교 유형 넷을 받는다', async () => {
  const fetch = stubFetch();
  const result = await calculateChapter2Allocation({
    situation: 'RATE_UP',
    allocation: { stock: 40, bond: 30, gold: 10, cash: 20 },
  });
  expect(result.plans.map((plan) => plan.comparisonType)).toEqual([
    'MINE',
    'CONSERVATIVE',
    'MODERATE',
    'GROWTH',
    'AGGRESSIVE',
  ]);
  expect(result.plans.map((plan) => plan.name)).toEqual([
    '내 배분',
    '안정추구형',
    '위험중립형',
    '적극투자형',
    '공격투자형',
  ]);
  expect(result.plans[4].allocation).toEqual({
    stock: 70,
    bond: 20,
    gold: 5,
    cash: 5,
  });
  expect(result.baseValue).toBe(100);
  expect(result.plans[0].returnRate).toBeCloseTo(-0.033, 8);
  expect(result.plans[0].topContribution?.type).toBe('CASH');
  expect(result.plans[0].worstContribution?.type).toBe('STOCK');
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/2/allocation',
    expect.objectContaining({ method: 'POST' }),
  );
});

it('Chapter 2 계산은 모르는 상황이나 합계 100이 아닌 비중을 거절한다', async () => {
  stubFetch();
  await expect(
    calculateChapter2Allocation({
      situation: 'UNKNOWN',
      allocation: { stock: 40, bond: 30, gold: 10, cash: 20 },
    }),
  ).rejects.toMatchObject({ code: 'INVALID_REQUEST', status: 400 });
  await expect(
    calculateChapter2Allocation({
      situation: 'RATE_UP',
      allocation: { stock: 40, bond: 30, gold: 10, cash: 10 },
    }),
  ).rejects.toMatchObject({ code: 'INVALID_REQUEST', status: 400 });
});

it('학습 상태 조회는 Chapter 3개의 수료·해금 상태를 돌려준다', async () => {
  stubFetch();
  const status = await getLearningStatus();
  expect(status.chapters.map((c) => c.chapterId)).toEqual([1, 2, 3]);
  expect(status.chapters[0]).toMatchObject({ unlocked: true });
});
