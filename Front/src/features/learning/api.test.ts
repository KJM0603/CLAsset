import { afterEach, expect, it, vi } from 'vitest';
import { getChapter1Content } from './api';
import { handleMockRequest } from '@/mocks/handlers';
import { mockLearningContent } from '@/mocks/data/learning';

afterEach(() => vi.unstubAllGlobals());
it('실제 요청 함수가 Chapter 1 mock endpoint와 동일한 계약을 사용한다', async () => {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const response = await handleMockRequest(
      new Request(`http://localhost${path}`, init),
      '',
    );
    if (!response) throw new Error('mock route missing');
    return response;
  });
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  expect(await getChapter1Content(controller.signal)).toEqual(
    mockLearningContent,
  );
  expect(fetch).toHaveBeenCalledWith(
    '/api/learning/chapters/1',
    expect.objectContaining({ signal: controller.signal }),
  );
});
