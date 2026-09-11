import { afterEach, expect, it, vi } from 'vitest';
import {
  getChapter1Content,
  getLearningProgress,
  saveLearningProgress,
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
  expect(await getChapter1Content(controller.signal)).toEqual(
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
