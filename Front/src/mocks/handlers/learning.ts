import type { Chapter2Allocation } from '@/features/learning/chapter2Draft';
import type {
  Chapter2AssetType,
  Chapter2ComparisonType,
  Chapter2Plan,
  Chapter2Situation,
  ChapterContentResponse,
  LearningProgress,
  LearningResponseRequest,
  LearningStatus,
} from '@/features/learning/types';
import {
  mockChapter2ModelVersion,
  mockChapter2Situations,
  type MockChapter2Situation,
} from '@/mocks/data/chapter2';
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

const CHAPTER2_ASSET_ORDER: Chapter2AssetType[] = [
  'STOCK',
  'BOND',
  'GOLD',
  'CASH',
];

const chapter2AssetKeys: Record<Chapter2AssetType, keyof Chapter2Allocation> = {
  STOCK: 'stock',
  BOND: 'bond',
  GOLD: 'gold',
  CASH: 'cash',
};

/** 서버 고정 비교 유형. Back 의 Chapter2ComparisonType 과 같은 코드·이름·비중이다. */
const chapter2Comparisons: {
  comparisonType: Chapter2ComparisonType;
  name: string;
  allocation: Chapter2Allocation;
}[] = [
  {
    comparisonType: 'CONSERVATIVE',
    name: '안정추구형',
    allocation: { stock: 10, bond: 50, gold: 10, cash: 30 },
  },
  {
    comparisonType: 'MODERATE',
    name: '위험중립형',
    allocation: { stock: 30, bond: 40, gold: 10, cash: 20 },
  },
  {
    comparisonType: 'GROWTH',
    name: '적극투자형',
    allocation: { stock: 50, bond: 30, gold: 10, cash: 10 },
  },
  {
    comparisonType: 'AGGRESSIVE',
    name: '공격투자형',
    allocation: { stock: 70, bond: 20, gold: 5, cash: 5 },
  },
];

/** 서버는 비율을 소수 8자리, 100원 기준 가치를 소수 2자리로 돌려준다. */
const rate8 = (value: number) => Number(value.toFixed(8));

function chapter2Plan(
  comparisonType: Chapter2ComparisonType,
  name: string,
  allocation: Chapter2Allocation,
  situation: MockChapter2Situation,
): Chapter2Plan {
  const assets = CHAPTER2_ASSET_ORDER.map((type) => {
    const reaction = situation.assets.find((asset) => asset.type === type)!;
    const ratio = allocation[chapter2AssetKeys[type]] / 100;
    return {
      type,
      ratio: rate8(ratio),
      returnRate: rate8(reaction.returnRate),
      contribution: rate8(ratio * reaction.returnRate),
      maxDrawdown: rate8(reaction.maxDrawdown),
      drawdownContribution: rate8(ratio * reaction.maxDrawdown),
      chainId: reaction.chainId,
      chain: reaction.chain,
    };
  });
  const returnRate = rate8(
    assets.reduce((sum, asset) => sum + asset.contribution, 0),
  );
  const maxDrawdown = rate8(
    assets.reduce((sum, asset) => sum + asset.drawdownContribution, 0),
  );
  const best = assets
    .filter((asset) => asset.contribution > 0)
    .sort((a, b) => b.contribution - a.contribution)[0];
  const worst = assets
    .filter((asset) => asset.contribution < 0)
    .sort((a, b) => a.contribution - b.contribution)[0];
  return {
    comparisonType,
    name,
    allocation,
    endValue: Number((100 * (1 + returnRate)).toFixed(2)),
    returnRate,
    maxDrawdown,
    assets,
    topContribution: best
      ? {
          type: best.type,
          contribution: best.contribution,
          chainId: best.chainId,
        }
      : null,
    worstContribution: worst
      ? {
          type: worst.type,
          contribution: worst.contribution,
          chainId: worst.chainId,
        }
      : null,
  };
}

function isChapter2Percentage(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  );
}

async function handleChapter2Allocation(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    situation?: unknown;
    allocation?: Record<string, unknown>;
  } | null;
  const situation = mockChapter2Situations.find(
    (item) => item.code === body?.situation,
  );
  if (!situation)
    return error(400, 'INVALID_REQUEST', '지원하지 않는 학습 상황입니다.');
  const values = CHAPTER2_ASSET_ORDER.map(
    (type) => body?.allocation?.[chapter2AssetKeys[type]],
  );
  if (!values.every(isChapter2Percentage))
    return error(400, 'INVALID_REQUEST', '유효하지 않은 비중입니다.');
  const allocation: Chapter2Allocation = {
    stock: values[0],
    bond: values[1],
    gold: values[2],
    cash: values[3],
  };
  const sum = values.reduce((total, value) => total + value, 0);
  if (sum !== 100)
    return error(
      400,
      'INVALID_REQUEST',
      '네 자산 비중의 합계는 100이어야 합니다.',
    );
  return Response.json({
    situation: toChapter2Situation(situation),
    modelVersion: mockChapter2ModelVersion,
    baseValue: 100,
    plans: [
      chapter2Plan('MINE', '내 배분', allocation, situation),
      ...chapter2Comparisons.map((comparison) =>
        chapter2Plan(
          comparison.comparisonType,
          comparison.name,
          comparison.allocation,
          situation,
        ),
      ),
    ],
  });
}

/** 목록·계산 응답의 상황 부분은 반응표 숫자를 빼고 화면이 그리는 값만 담는다. */
function toChapter2Situation(
  situation: MockChapter2Situation,
): Chapter2Situation {
  return {
    stage: situation.stage,
    code: situation.code,
    title: situation.title,
    conditions: situation.conditions,
    influencePaths: situation.influencePaths,
  };
}

export async function handleLearningRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (
    pathname === '/api/tutor/learning/capabilities' &&
    request.method === 'GET'
  ) {
    return Response.json({ tutorAvailable: false });
  }
  if (pathname === '/api/learning/progress') {
    if (request.method === 'GET') return Response.json(progress);
    if (request.method !== 'PUT') return null;
    progress = (await request.json()) as LearningProgress;
    return new Response(null, { status: 204 });
  }
  if (pathname === '/api/learning/chapters/2/situations') {
    if (request.method !== 'GET') return null;
    return Response.json(mockChapter2Situations.map(toChapter2Situation));
  }
  if (pathname === '/api/learning/chapters/2/allocation') {
    if (request.method !== 'POST') return null;
    return handleChapter2Allocation(request);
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
  const tutorBacktestMatch =
    /^\/api\/tutor\/learning\/backtests\/([^/]+)$/.exec(pathname);
  const backtestMatch =
    SCENARIO_BACKTEST_PATH.exec(pathname) ?? tutorBacktestMatch;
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
    return Response.json(
      tutorBacktestMatch
        ? { execution: mockChapter3Backtest, tutorToken: null }
        : mockChapter3Backtest,
    );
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
