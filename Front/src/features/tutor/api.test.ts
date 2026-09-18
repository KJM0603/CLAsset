import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { handleMockRequest } from '@/mocks/handlers';
import { postTutorTurn } from './api';

afterEach(() => vi.unstubAllGlobals());

function stubMockFetch(pageSearch = '') {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const response = await handleMockRequest(
      new Request(`http://localhost${path}`, init),
      pageSearch,
    );
    if (!response) throw new Error('mock route missing');
    return response;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it('튜터 턴 API 계약을 사용한다', async () => {
  const fetch = stubMockFetch();
  const body = {
    portfolioId: 1,
    scopeId: 'P',
    questionId: 'Q.EXPECTATION',
    questionText: '이 전략의 전체 결과는 예상했던 것과 비슷했나요?',
    choiceId: 'DONT_KNOW',
    prior: [],
  };

  const response = await postTutorTurn(body);

  expect(fetch.mock.calls[0]?.[0]).toBe('/api/tutor/turns');
  expect(fetch.mock.calls[0]?.[1]?.method).toBe('POST');
  expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual(body);
  expect(response).toMatchObject({
    source: 'LLM',
    scopeId: 'P',
    next: { id: 'Q.CHECK' },
  });
});

it('튜터 오류 코드를 ApiError로 전달한다', async () => {
  stubMockFetch('?mockScenario=tutor-rate-limited');

  await expect(
    postTutorTurn({
      portfolioId: 1,
      scopeId: 'P',
      questionId: 'Q.FREE',
      questionText: '더 궁금한 점이 있으면 물어보세요.',
      message: '기여도는 어떻게 읽어요?',
      prior: [],
    }),
  ).rejects.toMatchObject({
    constructor: ApiError,
    status: 429,
    code: 'TUTOR_RATE_LIMITED',
  });
});
