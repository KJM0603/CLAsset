import type {
  InterpretationChoice,
  InterpretationScope,
  ResultInterpretationResponse,
} from '@/features/interpretation/types';
import type {
  TutorNextQuestion,
  TutorTurnResponse,
} from '@/features/tutor/types';
import { mockInterpretationFor } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import type { MockScenario } from '@/mocks/scenario';

/** 백엔드 TutorStage: 답한 질문 → 다음 질문 */
const NEXT_STAGE = {
  'Q.EXPECTATION': 'Q.CHECK',
  'Q.CHECK': 'Q.SUMMARY',
  'Q.SUMMARY': 'Q.FREE',
  'Q.FREE': 'Q.FREE',
} as const;
type QuestionId = keyof typeof NEXT_STAGE;

/** 백엔드 TutorTemplates의 다음 질문 */
const NEXT_QUESTIONS: Record<QuestionId, TutorNextQuestion> = {
  'Q.EXPECTATION': {
    id: 'Q.CHECK',
    text: '이 설명에서 새롭게 알게 된 점은 무엇인가요?',
    chips: ['잘 모르겠어요', '쉬운 말로 다시 설명해 주세요'],
  },
  'Q.CHECK': {
    id: 'Q.SUMMARY',
    text: '이 결과를 내 말로 한두 문장으로 정리해 볼까요?',
    chips: ['잘 모르겠어요'],
  },
  'Q.SUMMARY': {
    id: 'Q.FREE',
    text: '더 궁금한 점이 있으면 물어보세요.',
    chips: ['최대 낙폭이 무슨 뜻이에요?', '기여도는 어떻게 읽어요?'],
  },
  'Q.FREE': {
    id: 'Q.FREE',
    text: '더 궁금한 점이 있으면 물어보세요.',
    chips: ['최대 낙폭이 무슨 뜻이에요?', '기여도는 어떻게 읽어요?'],
  },
};
const REDIRECT_NEXT: TutorNextQuestion = {
  id: 'Q.FREE',
  text: '이 결과에서 가장 궁금한 점은 무엇인가요?',
  chips: ['가장 크게 끌어내린 자산이 궁금해요', '최대 낙폭이 무슨 뜻이에요?'],
};
const FALLBACK_FEEDBACK =
  '지금은 AI 설명을 만들지 못해 준비된 설명으로 안내할게요.';
const REDIRECT_FEEDBACK =
  '특정 종목을 사거나 팔지, 비중을 얼마로 둘지는 정해 드릴 수 없어요. 대신 이 결과가 어떻게 만들어졌는지 함께 읽어 볼 수 있어요.';
const REDIRECT_BODY =
  '이 숫자가 어떤 자산에서 나왔는지부터 같이 살펴볼 수 있어요.';
const REDIRECT_LIMIT = '과거 결과는 미래를 예측하거나 보장하지 않아요.';
const CAUSAL_NOTICE =
  '이 결과만으로 원인이라고 확인할 수는 없어요. 가능한 설명 중 하나로 함께 살펴봐요.';
/** 백엔드 AdviceFilter·TutorService와 같은 패턴 */
const ADVICE_REQUEST =
  /사도|사야|팔아도|팔아야|매수|매도|추천|몇\s*(%|퍼센트)|얼마나 (넣|담)|어떤 종목|뭘 사/;
const CAUSAL_GUESS =
  /(때문|탓|원인|올라서|내려서|떨어져서|올라가서|하락해서|상승해서)/;
const WANTS_EASIER = /모르|쉬운/;
const MAX_MESSAGE_LENGTH = 500;
const MAX_PRIOR = 2;
const EXPECTATION_FEEDBACK: Record<string, string> = {
  EXPECTED: '예상과 비슷했군요. 그렇게 본 까닭을 떠올리며 같이 읽어 봐요.',
  BIGGER_THAN_EXPECTED:
    '움직임이 크게 느껴졌군요. 어디에서 커졌는지 같이 살펴봐요.',
  UNEXPECTED: '예상과 달랐군요. 어떤 점이 달랐는지 같이 짚어 봐요.',
  DONT_KNOW: '괜찮아요. 쉬운 말로 먼저 풀어 볼게요.',
  EXPLAIN_FIRST: '좋아요. 설명부터 볼게요.',
};
/** 자유 질문에서 먼저 꺼낼 개념 */
const FREE_TOPICS: Array<[RegExp, string]> = [
  [/낙폭/, 'C.MDD_DEFINITION'],
  [/기여/, 'C.CONTRIBUTION'],
  [/채권|금리/, 'C.RATE_BOND_PRICE'],
  [/현금/, 'C.CASH_ROLE'],
  [/물가/, 'C.INFLATION_PURCHASING_POWER'],
  [/금/, 'C.GOLD_ROLE'],
];

interface Turn {
  portfolioId: number;
  scopeId: string;
  questionId: QuestionId;
  choiceId: string | null;
  message: string | null;
}

let turnCount = 0;

const fail = (status: number, code: string, message: string) =>
  Response.json({ status, code, message }, { status });
const invalid = () => fail(400, 'INVALID_REQUEST', '요청 값을 확인해 주세요.');

/** 백엔드 TutorTurnRequest 검증과 같은 조건. 맞지 않으면 null */
function parseTurn(body: unknown): Turn | null {
  if (!body || typeof body !== 'object') return null;
  const { portfolioId, scopeId, questionId, choiceId, message, prior } =
    body as Record<string, unknown>;
  if (typeof portfolioId !== 'number' || !Number.isSafeInteger(portfolioId)) {
    return null;
  }
  if (portfolioId <= 0) return null;
  if (typeof scopeId !== 'string' || !/^(P|I[1-3])$/.test(scopeId)) return null;
  if (typeof questionId !== 'string' || !(questionId in NEXT_STAGE))
    return null;
  if (message != null && typeof message !== 'string') return null;
  if (typeof message === 'string' && message.length > MAX_MESSAGE_LENGTH) {
    return null;
  }
  if (prior != null && (!Array.isArray(prior) || prior.length > MAX_PRIOR)) {
    return null;
  }
  const hasChoice = typeof choiceId === 'string' && choiceId.trim() !== '';
  const text = typeof message === 'string' ? message.trim() : '';
  if (!hasChoice && text === '') return null;
  if (hasChoice && questionId !== 'Q.EXPECTATION') return null;
  return {
    portfolioId,
    scopeId,
    questionId: questionId as QuestionId,
    choiceId: hasChoice ? (choiceId as string) : null,
    message: text === '' ? null : text,
  };
}

function conceptOf(pack: ResultInterpretationResponse, conceptId?: string) {
  return pack.concepts.find((concept) => concept.id === conceptId);
}

function matchedIssueIds(scope: InterpretationScope) {
  if (scope.intervalId === null) return [];
  return (
    mockResultIssues.intervals
      .find((interval) => interval.intervalId === scope.intervalId)
      ?.issues.map((issue) => issue.issueId) ?? []
  );
}

function response(
  source: TutorTurnResponse['source'],
  scope: InterpretationScope,
  parts: Omit<TutorTurnResponse, 'turnId' | 'source' | 'scopeId'>,
): TutorTurnResponse {
  turnCount += 1;
  return {
    turnId: `mock-turn-${turnCount}`,
    source,
    scopeId: scope.scopeId,
    ...parts,
  };
}

/** 조언 요청을 학습 쪽으로 돌린다(백엔드 TutorTemplates.redirect). */
function redirect(scope: InterpretationScope, notice: string | null) {
  const key = scope.facts.find((item) => item.id === scope.keyFactId);
  return response('TEMPLATE_REDIRECT', scope, {
    factIds: key ? [key.id] : [],
    issueIds: [],
    explanation: {
      feedback: REDIRECT_FEEDBACK,
      body: key ? `${key.text} ${REDIRECT_BODY}` : REDIRECT_BODY,
      limit: REDIRECT_LIMIT,
      conceptIds: [],
      misconceptionIds: [],
    },
    next: REDIRECT_NEXT,
    notice,
  });
}

/** AI 호출이나 검증이 실패했을 때의 준비된 설명(백엔드 TutorTemplates.fallback). */
function fallback(
  pack: ResultInterpretationResponse,
  scope: InterpretationScope,
  turn: Turn,
  choice: InterpretationChoice | undefined,
  notice: string | null,
) {
  const first = scope.explanations[0];
  const concept = conceptOf(pack, first?.conceptId);
  return response('TEMPLATE_FALLBACK', scope, {
    factIds: first?.reasonFactIds ?? [scope.keyFactId],
    issueIds: [],
    explanation: {
      feedback: FALLBACK_FEEDBACK,
      body: concept
        ? choice?.easier
          ? concept.easierBody
          : concept.body
        : null,
      limit: concept?.limit ?? scope.limits[0] ?? null,
      conceptIds: concept ? [concept.id] : [],
      misconceptionIds: scope.misconceptionIds,
    },
    next: NEXT_QUESTIONS[turn.questionId],
    notice,
  });
}

/** 목 AI 답. 단계마다 정해진 문장으로 대화 흐름만 재현한다. */
function answer(
  pack: ResultInterpretationResponse,
  scope: InterpretationScope,
  turn: Turn,
  choice: InterpretationChoice | undefined,
  notice: string | null,
) {
  const message = turn.message ?? '';
  const wantsEasier = choice?.easier === true || WANTS_EASIER.test(message);
  const firstId =
    choice?.followUpConceptIds[0] ?? scope.explanations[0]?.conceptId;
  let feedback: string;
  let body: string | null;
  let concept = conceptOf(pack, firstId);
  let factIds = [scope.keyFactId];
  let issueIds: number[] = [];
  switch (turn.questionId) {
    case 'Q.EXPECTATION':
      feedback = choice
        ? (EXPECTATION_FEEDBACK[choice.id] ??
          '고른 답을 바탕으로 이어서 살펴볼게요.')
        : '답해 줘서 고마워요. 이 결과의 숫자부터 같이 읽어 봐요.';
      body = concept ? (wantsEasier ? concept.easierBody : concept.body) : null;
      issueIds = matchedIssueIds(scope);
      break;
    case 'Q.CHECK':
      if (!wantsEasier) {
        concept = conceptOf(pack, scope.explanations[1]?.conceptId) ?? concept;
      }
      feedback = wantsEasier
        ? '괜찮아요. 한 번 더 쉬운 말로 짚어 볼게요.'
        : '짚어 준 점을 바탕으로 이어서 볼게요.';
      body = concept ? (wantsEasier ? concept.easierBody : concept.body) : null;
      break;
    case 'Q.SUMMARY':
      concept = undefined;
      feedback = wantsEasier
        ? '괜찮아요. 이렇게 정리해 볼 수 있어요.'
        : '정리해 줘서 고마워요.';
      body = `계산으로 확인한 사실({{${scope.keyFactId}}})과 가능한 설명을 나눠서 말하면 더 분명해져요. 한 기간의 결과가 다른 기간에도 그대로 나타난다고 보기는 어려워요.`;
      break;
    case 'Q.FREE': {
      const topic = FREE_TOPICS.find(([pattern]) => pattern.test(message));
      concept = conceptOf(pack, topic?.[1]) ?? concept;
      feedback = '궁금한 점을 같이 볼게요.';
      body = concept?.body ?? null;
      factIds = scope.explanations[0]?.reasonFactIds ?? factIds;
      break;
    }
  }
  const misconceptionIds = scope.misconceptionIds.slice(0, 1);
  if (message.includes('변동성'))
    misconceptionIds.push('M.SMALL_MDD_LOW_VOLATILITY');
  return response('LLM', scope, {
    factIds,
    issueIds,
    explanation: {
      feedback,
      body,
      limit: concept?.limit ?? scope.limits[0] ?? null,
      conceptIds: concept ? [concept.id] : [],
      misconceptionIds: [...new Set(misconceptionIds)],
    },
    next: NEXT_QUESTIONS[turn.questionId],
    notice,
  });
}

/**
 * `POST /api/tutor/turns` 목. 백엔드처럼 요청을 검증하고, 조언 요청은 우회 답, 그 밖에는 단계별 목 AI 답을 준다.
 * `tutor-fallback`은 준비된 설명, `tutor-disabled`·`tutor-rate-limited`·`tutor-busy`는 404·429·503을 재현한다.
 */
export async function handleTutorRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (request.method !== 'POST' || url.pathname !== '/api/tutor/turns') {
    return null;
  }
  if (scenario === 'tutor-delay') {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  if (scenario === 'tutor-disabled') {
    return fail(404, 'TUTOR_DISABLED', 'AI 튜터를 지금은 사용할 수 없습니다.');
  }
  if (scenario === 'tutor-rate-limited') {
    return fail(
      429,
      'TUTOR_RATE_LIMITED',
      'AI 튜터 사용 한도에 도달했습니다. 잠시 뒤 다시 시도해 주세요.',
    );
  }
  if (scenario === 'tutor-busy') {
    return fail(
      503,
      'TUTOR_BUSY',
      'AI 튜터가 다른 질문을 처리하고 있습니다. 잠시 뒤 다시 시도해 주세요.',
    );
  }
  const turn = parseTurn(await request.json().catch(() => null));
  if (!turn) return invalid();
  const pack = mockInterpretationFor(turn.portfolioId);
  if (!pack) return fail(404, 'RESULT_NOT_FOUND', '결과를 찾을 수 없습니다.');
  const scope = [pack.overview, ...pack.intervals].find(
    (item) => item.scopeId === turn.scopeId,
  );
  if (!scope) return invalid();
  const choice = turn.choiceId
    ? scope.question.choices.find((item) => item.id === turn.choiceId)
    : undefined;
  if (turn.choiceId && !choice) return invalid();
  const notice =
    turn.message && CAUSAL_GUESS.test(turn.message) ? CAUSAL_NOTICE : null;
  if (turn.message && ADVICE_REQUEST.test(turn.message)) {
    return Response.json(redirect(scope, notice));
  }
  return Response.json(
    scenario === 'tutor-fallback'
      ? fallback(pack, scope, turn, choice, notice)
      : answer(pack, scope, turn, choice, notice),
  );
}
