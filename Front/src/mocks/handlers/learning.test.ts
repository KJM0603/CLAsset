import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockLearningContent } from '@/mocks/data/learning';
import { handleMockRequest } from '@/mocks/handlers';
import {
  learningStatusOf,
  resetMockLearningStatus,
} from '@/mocks/handlers/learning';
import type {
  Chapter3ScenarioResponse,
  ChapterContentResponse,
  LearningStatus,
} from '@/features/learning/types';
import type { AssetResponse } from '@/features/rehearsal/types';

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
  it('GET 응답에 빈 답안을 채우고, 오류를 재현하고, 다른 Chapter는 처리하지 않는다', async () => {
    const content = (await (
      await handleMockRequest(request(), '')
    )?.json()) as ChapterContentResponse;
    const quiz = content.bundles[0].pages[3].elements.find(
      (e) => e.type === 'QUIZ',
    )!;
    const matching = content.bundles[2].pages[4].elements.find(
      (e) => e.type === 'MATCHING',
    )!;
    expect(quiz.selectedOptionId).toBeNull();
    expect(matching.selections).toEqual({});
    expect(content.bundles.length).toBe(mockLearningContent.bundles.length);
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

describe('확인 문제 답안 저장', () => {
  const put = (elementId: string, body: unknown, chapter = 1) =>
    handleMockRequest(
      new Request(
        `http://localhost/api/learning/chapters/${chapter}/responses/${elementId}`,
        { method: 'PUT', body: JSON.stringify(body) },
      ),
      '',
    );
  const load = async () =>
    (await (await handleMockRequest(request(), ''))?.json()) as
      ChapterContentResponse | undefined;
  const quiz = mockLearningContent.bundles[0].pages[3].elements.find(
    (e) => e.type === 'QUIZ',
  )!;
  const matching = mockLearningContent.bundles[2].pages[4].elements.find(
    (e) => e.type === 'MATCHING',
  )!;

  it('저장한 답안을 콘텐츠 응답에 합치고 빈 selections는 삭제한다', async () => {
    const chosen = quiz.options[0].optionId;
    const saved = await put(quiz.questionId, {
      type: 'QUIZ',
      selectedOptionId: chosen,
    });
    expect(saved?.status).toBe(200);
    expect(await saved?.json()).toMatchObject({
      elementId: quiz.questionId,
      selectedOptionId: chosen,
    });
    const selections = {
      [matching.items[0].itemId]: matching.options[0].optionId,
    };
    expect(
      (await put(matching.matchingId, { type: 'MATCHING', selections }))
        ?.status,
    ).toBe(200);
    let content = await load();
    expect(
      content?.bundles[0].pages[3].elements.find((e) => e.type === 'QUIZ')
        ?.selectedOptionId,
    ).toBe(chosen);
    expect(
      content?.bundles[2].pages[4].elements.find((e) => e.type === 'MATCHING')
        ?.selections,
    ).toEqual(selections);
    expect(
      (await put(matching.matchingId, { type: 'MATCHING', selections: {} }))
        ?.status,
    ).toBe(200);
    content = await load();
    expect(
      content?.bundles[2].pages[4].elements.find((e) => e.type === 'MATCHING')
        ?.selections,
    ).toEqual({});
  });

  it('없는 문제·선택지·Chapter를 거절한다', async () => {
    expect(
      (await put(quiz.questionId, { type: 'QUIZ', selectedOptionId: 'X' }))
        ?.status,
    ).toBe(400);
    expect(
      (
        await put(matching.matchingId, {
          type: 'MATCHING',
          selections: { [matching.items[0].itemId]: 'X' },
        })
      )?.status,
    ).toBe(400);
    expect((await put('C1-99-Q01', { type: 'QUIZ' }))?.status).toBe(404);
    expect((await put(quiz.questionId, { type: 'QUIZ' }, 2))?.status).toBe(404);
    expect(
      await handleMockRequest(
        new Request(
          `http://localhost/api/learning/chapters/1/responses/${quiz.questionId}`,
        ),
        '',
      ),
    ).toBeNull();
  });
});

describe('Chapter 수료 저장', () => {
  const post = (chapter: number | string) =>
    handleMockRequest(
      new Request(
        `http://localhost/api/learning/chapters/${chapter}/complete`,
        { method: 'POST' },
      ),
      '',
    );
  const status = (search = '') =>
    handleMockRequest(
      new Request('http://localhost/api/learning/status'),
      search,
    );
  beforeEach(resetMockLearningStatus);

  it('직전 장을 수료해야 다음 장을 수료할 수 있고, 중복 수료는 멱등이다', async () => {
    // 서버와 같은 순서 검증: 1장 전에 2장은 409
    const early = await post(2);
    expect(early?.status).toBe(409);
    expect(await early?.json()).toMatchObject({
      code: 'PREVIOUS_CHAPTER_NOT_COMPLETED',
    });

    const first = await post(1);
    expect(first?.status).toBe(200);
    expect(await first?.json()).toEqual({ chapterId: 1, completed: true });
    expect((await post(1))?.status).toBe(200);
    expect((await post(2))?.status).toBe(200);
    expect((await post(4))?.status).toBe(404);
    expect(
      await handleMockRequest(
        new Request('http://localhost/api/learning/chapters/1/complete'),
        '',
      ),
    ).toBeNull();
  });

  it('상태 조회는 수료 여부와 해금을 함께 돌려주고, 수료하면 다음 장이 열린다', async () => {
    expect(await (await status())?.json()).toEqual(learningStatusOf([]));
    expect(learningStatusOf([]).chapters.map((c) => c.unlocked)).toEqual([
      true,
      false,
      false,
    ]);

    await post(1);
    const after = (await (await status())?.json()) as LearningStatus;
    expect(after.chapters[0]).toEqual({
      chapterId: 1,
      completed: true,
      unlocked: true,
    });
    expect(after.chapters[1]?.unlocked).toBe(true);
    expect(after.chapters[2]?.unlocked).toBe(false);

    expect((await status('?mockScenario=learning-status-error'))?.status).toBe(
      500,
    );
    expect(
      await handleMockRequest(
        new Request('http://localhost/api/learning/status', {
          method: 'POST',
        }),
        '',
      ),
    ).toBeNull();
  });
});

describe('Chapter 3 시나리오·종목 계약', () => {
  const get = (path: string, pageSearch = '') =>
    handleMockRequest(new Request(`http://localhost${path}`), pageSearch);
  const base = '/api/learning/chapters/3/scenarios';

  it('시나리오는 고정 기간·투자금과 배분 규칙을 함께 준다', async () => {
    const response = await get(`${base}/SCENARIO_01`);
    const body = (await response?.json()) as Chapter3ScenarioResponse;

    expect(response?.status).toBe(200);
    expect(body.investmentPeriod).toEqual({
      startDate: '2020-02-19',
      endDate: '2020-03-23',
    });
    expect(body.totalAmount).toBe(body.allocationRules.requiredTotalAmount);
    expect(body.totalAmount % body.allocationRules.amountUnit).toBe(0);
    expect(body.allocationRules.zeroAmountSecurityIncluded).toBe(false);
  });

  it('등록되지 않은 시나리오는 404다', async () => {
    const response = await get(`${base}/SCENARIO_99`);
    expect(response?.status).toBe(404);
    expect(((await response?.json()) as { code: string }).code).toBe(
      'LEARNING_SCENARIO_NOT_FOUND',
    );
  });

  it('종목은 type으로만 조회하고 잘못된 type은 400이다', async () => {
    const etf = await get(`${base}/SCENARIO_01/assets?type=ETF`);
    expect(((await etf?.json()) as AssetResponse[]).length).toBeGreaterThan(0);

    const invalid = await get(`${base}/SCENARIO_01/assets?type=BOND`);
    expect(invalid?.status).toBe(400);
    expect(((await invalid?.json()) as { code: string }).code).toBe(
      'INVALID_REQUEST',
    );
  });

  it('조건에 맞는 종목이 없으면 빈 배열을 준다', async () => {
    const response = await get(
      `${base}/SCENARIO_01/assets?type=ETF`,
      '?mockScenario=chapter3-asset-empty',
    );
    expect(await response?.json()).toEqual([]);
  });
});
