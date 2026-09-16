import type {
  ChapterContentResponse,
  LearningProgress,
  LearningResponseRequest,
  LearningStatus,
} from '@/features/learning/types';
import {
  mockChapter3Assets,
  mockChapter3Backtest,
  mockChapter3Scenario,
} from '@/mocks/data/chapter3';
import { mockLearningContent } from '@/mocks/data/learning';
import type { MockScenario } from '@/mocks/scenario';

// 개발 서버가 살아 있는 동안만 유지되는 진도. 서버와 같은 미시작 초기값이다.
let progress: LearningProgress = { chapterId: 1, bundleId: null, pageId: null };
// 확인 문제 답안. 키는 questionId 또는 matchingId다.
const responses = new Map<string, LearningResponseRequest>();
// 수료한 Chapter. 서버처럼 직전 장을 수료해야 다음 장을 수료할 수 있다.
const completed = new Set<number>();

const CHAPTER_IDS = [1, 2, 3] as const;

/** 수료 목록으로 서버와 같은 상태 응답을 만든다. 해금은 1장이거나 직전 장 수료. */
export function learningStatusOf(completedChapters: number[]): LearningStatus {
  return {
    chapters: CHAPTER_IDS.map((chapterId) => ({
      chapterId,
      completed: completedChapters.includes(chapterId),
      unlocked: chapterId === 1 || completedChapters.includes(chapterId - 1),
    })),
  };
}

/** 테스트가 서로 영향을 주지 않도록 수료 상태를 비운다. */
export function resetMockLearningStatus() {
  completed.clear();
}

const RESPONSE_PATH = /^\/api\/learning\/chapters\/(\d+)\/responses\/([^/]+)$/;
const COMPLETE_PATH = /^\/api\/learning\/chapters\/(\d+)\/complete$/;
const SCENARIO_PATH = /^\/api\/learning\/chapters\/3\/scenarios\/([^/]+)$/;
const SCENARIO_ASSET_PATH =
  /^\/api\/learning\/chapters\/3\/scenarios\/([^/]+)\/assets$/;
const SCENARIO_BACKTEST_PATH =
  /^\/api\/learning\/chapters\/3\/scenarios\/([^/]+)\/backtest$/;

const error = (status: number, code: string, message: string) =>
  Response.json({ status, code, message }, { status });

const delay = () => new Promise((resolve) => setTimeout(resolve, 2000));

const notFoundScenario = () =>
  error(
    404,
    'LEARNING_SCENARIO_NOT_FOUND',
    'Chapter 3 시나리오를 찾을 수 없습니다.',
  );

const questions = mockLearningContent.bundles
  .flatMap((b) => b.pages)
  .flatMap((p) => p.elements)
  .filter((e) => e.type === 'QUIZ' || e.type === 'MATCHING');

/** 저장된 답안을 서버처럼 콘텐츠 응답에 합친다. */
function withResponses(
  content: ChapterContentResponse,
): ChapterContentResponse {
  return {
    ...content,
    bundles: content.bundles.map((bundle) => ({
      ...bundle,
      pages: bundle.pages.map((page) => ({
        ...page,
        elements: page.elements.map((element) => {
          if (element.type === 'QUIZ') {
            const saved = responses.get(element.questionId);
            return {
              ...element,
              selectedOptionId:
                saved?.type === 'QUIZ' ? saved.selectedOptionId : null,
            };
          }
          if (element.type === 'MATCHING') {
            const saved = responses.get(element.matchingId);
            return {
              ...element,
              selections: saved?.type === 'MATCHING' ? saved.selections : {},
            };
          }
          return element;
        }),
      })),
    })),
  };
}

async function handleResponseSave(
  request: Request,
  chapterId: number,
  elementId: string,
) {
  if (chapterId !== 1)
    return error(404, 'LEARNING_CHAPTER_NOT_FOUND', '해당 Chapter가 없습니다.');
  const element = questions.find((e) =>
    e.type === 'QUIZ' ? e.questionId === elementId : e.matchingId === elementId,
  );
  if (!element)
    return error(404, 'LEARNING_CONTENT_NOT_FOUND', '확인 문제가 없습니다.');
  // 검증 전이라 형태를 믿지 않는다.
  const body = (await request.json().catch(() => null)) as {
    type?: unknown;
    selectedOptionId?: unknown;
    selections?: unknown;
  } | null;
  const invalid = () =>
    error(400, 'INVALID_REQUEST', '유효하지 않은 답안입니다.');
  if (element.type === 'QUIZ') {
    const selected = body?.selectedOptionId;
    if (
      body?.type !== 'QUIZ' ||
      typeof selected !== 'string' ||
      !element.options.some((o) => o.optionId === selected)
    )
      return invalid();
    responses.set(elementId, { type: 'QUIZ', selectedOptionId: selected });
  } else {
    const selections = body?.selections;
    if (
      body?.type !== 'MATCHING' ||
      typeof selections !== 'object' ||
      selections === null ||
      Object.entries(selections).some(
        ([itemId, optionId]) =>
          !element.items.some((i) => i.itemId === itemId) ||
          !element.options.some((o) => o.optionId === optionId),
      )
    )
      return invalid();
    const next = selections as Record<string, string>;
    if (Object.keys(next).length === 0) responses.delete(elementId);
    else responses.set(elementId, { type: 'MATCHING', selections: next });
  }
  // 빈 selections로 삭제한 뒤에는 빈 선택 상태를 그대로 돌려준다.
  const saved: LearningResponseRequest = responses.get(elementId) ?? {
    type: 'MATCHING',
    selections: {},
  };
  return Response.json({
    elementId,
    ...saved,
    updatedAt: new Date().toISOString(),
  });
}

export async function handleLearningRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/learning/progress') {
    if (request.method === 'GET') return Response.json(progress);
    if (request.method !== 'PUT') return null;
    progress = (await request.json()) as LearningProgress;
    return new Response(null, { status: 204 });
  }
  if (pathname === '/api/learning/status') {
    if (request.method !== 'GET') return null;
    if (scenario === 'learning-status-delay')
      await new Promise((resolve) => setTimeout(resolve, 2000));
    if (scenario === 'learning-status-error')
      return error(
        500,
        'INTERNAL_SERVER_ERROR',
        '학습 상태를 불러오지 못했습니다.',
      );
    return Response.json(learningStatusOf([...completed]));
  }
  const scenarioMatch = SCENARIO_PATH.exec(pathname);
  if (scenarioMatch) {
    if (request.method !== 'GET') return null;
    if (scenario === 'chapter3-scenario-delay') await delay();
    if (scenario === 'chapter3-scenario-error')
      return error(
        500,
        'INTERNAL_SERVER_ERROR',
        '시나리오를 불러오지 못했습니다.',
      );
    if (
      scenarioMatch[1] !== mockChapter3Scenario.scenarioId ||
      scenario === 'chapter3-scenario-not-found'
    )
      return notFoundScenario();
    return Response.json(mockChapter3Scenario);
  }
  const assetMatch = SCENARIO_ASSET_PATH.exec(pathname);
  if (assetMatch) {
    if (request.method !== 'GET') return null;
    if (assetMatch[1] !== mockChapter3Scenario.scenarioId)
      return notFoundScenario();
    const type = new URL(request.url).searchParams.get('type');
    if (type !== 'ETF' && type !== 'STOCK')
      return error(
        400,
        'INVALID_REQUEST',
        'type은 ETF 또는 STOCK이어야 합니다.',
      );
    if (scenario === 'chapter3-asset-delay') await delay();
    if (scenario === 'chapter3-asset-error')
      return error(500, 'INTERNAL_SERVER_ERROR', '종목을 불러오지 못했습니다.');
    if (scenario === 'chapter3-asset-empty') return Response.json([]);
    return Response.json(mockChapter3Assets[type]);
  }
  const backtestMatch = SCENARIO_BACKTEST_PATH.exec(pathname);
  if (backtestMatch) {
    if (request.method !== 'POST') return null;
    if (backtestMatch[1] !== mockChapter3Scenario.scenarioId)
      return notFoundScenario();
    if (scenario === 'chapter3-backtest-delay') await delay();
    if (scenario === 'chapter3-backtest-504')
      return error(504, 'GATEWAY_TIMEOUT', '응답 시간이 초과됐습니다.');
    if (scenario === 'chapter3-backtest-error')
      return error(
        400,
        'AMOUNT_SUM_MISMATCH',
        '전체 배분금액의 합계는 10,000,000원이어야 합니다.',
      );
    return Response.json(mockChapter3Backtest);
  }
  const completeMatch = COMPLETE_PATH.exec(pathname);
  if (completeMatch) {
    if (request.method !== 'POST') return null;
    const chapterId = Number(completeMatch[1]);
    if (chapterId < 1 || chapterId > 3)
      return error(404, 'CHAPTER_NOT_FOUND', '학습 챕터를 찾을 수 없습니다.');
    if (chapterId > 1 && !completed.has(chapterId - 1))
      return error(
        409,
        'PREVIOUS_CHAPTER_NOT_COMPLETED',
        '선행 Chapter를 먼저 완료해 주세요.',
      );
    completed.add(chapterId);
    return Response.json({ chapterId, completed: true });
  }
  const responseMatch = RESPONSE_PATH.exec(pathname);
  if (responseMatch) {
    if (request.method !== 'PUT') return null;
    return handleResponseSave(
      request,
      Number(responseMatch[1]),
      decodeURIComponent(responseMatch[2]),
    );
  }
  if (request.method !== 'GET' || pathname !== '/api/learning/chapters/1')
    return null;
  if (scenario === 'learning-content-delay')
    await new Promise((resolve) => setTimeout(resolve, 2000));
  if (scenario === 'learning-content-error')
    return Response.json(
      {
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: '학습 콘텐츠를 불러오지 못했습니다.',
      },
      { status: 500 },
    );
  return Response.json(withResponses(mockLearningContent));
}
