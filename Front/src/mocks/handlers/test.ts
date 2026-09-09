import { delay, http, HttpResponse } from 'msw';
import type { ApiErrorDetail, ApiErrorResponse } from '@/api/types';
import { mockTestContent, mockTestResult } from '@/mocks/data/test';
import { getMockScenario } from '@/mocks/scenario';

const MOCK_DELAY_MS = 2_000;

const responseIdsByQuestion = new Map(
  mockTestContent.questions.map((question) => [
    question.id,
    new Set(question.responses.map((response) => response.id)),
  ]),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: ApiErrorDetail[],
) {
  const normalizedDetails = details?.map((detail) => ({
    ...detail,
    value: detail.value ?? null,
  }));
  const body: ApiErrorResponse = {
    status,
    code,
    message,
    ...(normalizedDetails?.length ? { details: normalizedDetails } : {}),
  };

  return HttpResponse.json(body, { status });
}

async function applyScenario(target: 'content' | 'result') {
  const scenario = getMockScenario();

  if (scenario === `${target}-delay`) {
    await delay(MOCK_DELAY_MS);
  }

  if (scenario === `${target}-error`) {
    return errorResponse(
      500,
      'INTERNAL_SERVER_ERROR',
      '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    );
  }

  return null;
}

function validateAnswers(answers: unknown[]): ApiErrorDetail[] {
  const details: ApiErrorDetail[] = [];
  const seenQuestionIds = new Set<string>();

  if (answers.length !== mockTestContent.questions.length) {
    details.push({
      field: 'answers',
      value: answers.length,
      reason: 'INVALID_ANSWER_COUNT',
    });
  }

  answers.forEach((answer, index) => {
    if (!isRecord(answer)) {
      details.push({
        field: `answers[${index}]`,
        value: answer,
        reason: 'INVALID_ANSWER',
      });
      return;
    }

    const { questionId, responseId } = answer;

    if (typeof questionId !== 'string') {
      details.push({
        field: `answers[${index}].questionId`,
        value: questionId,
        reason: 'INVALID_QUESTION_ID',
      });
      return;
    }

    if (seenQuestionIds.has(questionId)) {
      details.push({
        field: `answers[${index}].questionId`,
        value: questionId,
        reason: 'DUPLICATE_QUESTION',
      });
    }
    seenQuestionIds.add(questionId);

    const responseIds = responseIdsByQuestion.get(questionId);
    if (!responseIds) {
      details.push({
        field: `answers[${index}].questionId`,
        value: questionId,
        reason: 'QUESTION_NOT_FOUND',
      });
      return;
    }

    if (typeof responseId !== 'string' || !responseIds.has(responseId)) {
      details.push({
        field: `answers[${index}].responseId`,
        value: responseId,
        reason: 'RESPONSE_NOT_FOUND',
      });
    }
  });

  for (const question of mockTestContent.questions) {
    if (!seenQuestionIds.has(question.id)) {
      details.push({
        field: 'answers',
        value: question.id,
        reason: 'MISSING_QUESTION',
      });
    }
  }

  return details;
}

export const testHandlers = [
  http.get('/api/test/content', async () => {
    const scenarioResponse = await applyScenario('content');
    return scenarioResponse ?? HttpResponse.json(mockTestContent);
  }),
  http.post('/api/test/result', async ({ request }) => {
    const scenarioResponse = await applyScenario('result');
    if (scenarioResponse) {
      return scenarioResponse;
    }

    const body: unknown = await request.json().catch(() => null);

    if (!isRecord(body)) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        '요청 본문을 확인해 주세요.',
        [{ field: 'body', value: body, reason: 'INVALID_BODY' }],
      );
    }

    if (typeof body.testVersion !== 'string') {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        '테스트 버전을 확인해 주세요.',
        [
          {
            field: 'testVersion',
            value: body.testVersion,
            reason: 'INVALID_TEST_VERSION',
          },
        ],
      );
    }

    if (body.testVersion !== mockTestContent.testVersion) {
      return errorResponse(
        409,
        'TEST_VERSION_MISMATCH',
        '테스트 문항이 변경되었습니다. 다시 조회해 주세요.',
      );
    }

    if (!Array.isArray(body.answers)) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        '테스트 응답을 확인해 주세요.',
        [
          {
            field: 'answers',
            value: body.answers,
            reason: 'INVALID_ANSWERS',
          },
        ],
      );
    }

    const details = validateAnswers(body.answers);
    if (details.length > 0) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        '모든 테스트 문항에 올바르게 응답해 주세요.',
        details,
      );
    }

    return HttpResponse.json(mockTestResult);
  }),
];
