import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { handleMockRequest } from '@/mocks/handlers';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { getResultInterpretation } from './api';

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

it('결과 해석 API 계약을 사용한다', async () => {
  const fetch = stubMockFetch();

  expect(await getResultInterpretation(1)).toEqual(mockResultInterpretation);
  expect(fetch.mock.calls[0]?.[0]).toBe(
    '/api/result/interpretation?portfolioId=1',
  );
  expect(fetch.mock.calls[0]?.[1]?.method).toBeUndefined();
});

it('서버 오류를 ApiError로 전달한다', async () => {
  stubMockFetch('?mockScenario=result-interpretation-error');

  await expect(getResultInterpretation(1)).rejects.toBeInstanceOf(ApiError);
});
