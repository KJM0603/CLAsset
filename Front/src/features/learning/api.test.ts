import { afterEach, expect, it, vi } from 'vitest';
import {
  completeChapter,
  getChapter1Content,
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

it('학습 상태 조회는 Chapter 3개의 수료·해금 상태를 돌려준다', async () => {
  stubFetch();
  const status = await getLearningStatus();
  expect(status.chapters.map((c) => c.chapterId)).toEqual([1, 2, 3]);
  expect(status.chapters[0]).toMatchObject({ unlocked: true });
});
