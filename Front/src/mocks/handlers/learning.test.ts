import { describe, expect, it, vi } from 'vitest';
import { mockLearningContent } from '@/mocks/data/learning';
import { handleMockRequest } from '@/mocks/handlers';

const request = () => new Request('http://localhost/api/learning/chapters/1');
describe('Chapter 1 콘텐츠 계약', () => {
  it('7개 묶음과 31개 화면, 모든 문제와 이미지의 참조를 보존한다', () => {
    const pages = mockLearningContent.bundles.flatMap((b) => b.pages);
    expect(mockLearningContent.bundles).toHaveLength(7);
    expect(pages.map((p) => p.pageId)).toEqual(
      Array.from(
        { length: 31 },
        (_, i) => `C1-${String(i + 1).padStart(2, '0')}`,
      ),
    );
    const ids: string[] = [];
    for (const page of pages) {
      expect(page.elements.length).toBeGreaterThan(0);
      if (page.image) {
        expect(page.image.alt).not.toBe('');
        expect(page.image.src.startsWith('/images/learning/chapter1/')).toBe(
          true,
        );
      }
      for (const e of page.elements) {
        if (e.type === 'QUIZ') {
          ids.push(e.questionId, ...e.options.map((o) => o.optionId));
          expect(e.options.some((o) => o.optionId === e.correctOptionId)).toBe(
            true,
          );
          expect(e.correctFeedback && e.wrongFeedback).toBeTruthy();
        }
        if (e.type === 'MATCHING') {
          ids.push(
            e.matchingId,
            ...e.items.map((i) => i.itemId),
            ...e.options.map((o) => o.optionId),
          );
          expect(e.answers).toHaveLength(e.items.length);
          for (const answer of e.answers) {
            expect(e.items.some((i) => i.itemId === answer.itemId)).toBe(true);
            expect(e.options.some((o) => o.optionId === answer.optionId)).toBe(
              true,
            );
          }
        }
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(pages[22].elements.filter((e) => e.type === 'QUIZ')).toHaveLength(2);
  });
  it('GET 응답과 오류를 재현하고 다른 Chapter는 처리하지 않는다', async () => {
    expect(await (await handleMockRequest(request(), ''))?.json()).toEqual(
      mockLearningContent,
    );
    expect(
      (
        await handleMockRequest(
          request(),
          '?mockScenario=learning-content-error',
        )
      )?.status,
    ).toBe(500);
    expect(
      await handleMockRequest(
        new Request('http://localhost/api/learning/chapters/2'),
        '',
      ),
    ).toBeNull();
    expect(
      await handleMockRequest(new Request(request(), { method: 'POST' }), ''),
    ).toBeNull();
  });
  it('지연 시나리오는 2초 뒤 응답한다', async () => {
    vi.useFakeTimers();
    try {
      const response = handleMockRequest(
        request(),
        '?mockScenario=learning-content-delay',
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect((await response)?.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
