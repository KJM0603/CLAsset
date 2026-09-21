import type { ApiErrorDetail, ApiErrorResponse } from '@/api/types';
import { mockTestContent, mockTestResult } from '@/mocks/data/test';
import type { MockScenario } from '@/mocks/scenario';

const MOCK_DELAY_MS = 2_000;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

  return Response.json(body, { status });
}

async function applyScenario(
  target: 'content' | 'result',
  scenario: MockScenario | null,
) {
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

/** 목이 담당하지 않는 요청은 null을 반환해 실제 프록시로 넘긴다. */
export async function handleTestRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);

  if (request.method === 'GET' && pathname === '/api/test/content') {
    const scenarioResponse = await applyScenario('content', scenario);
    return scenarioResponse ?? Response.json(mockTestContent);
  }

  if (request.method === 'POST' && pathname === '/api/test/result') {
    const scenarioResponse = await applyScenario('result', scenario);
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

    if (
      typeof body.contentVersion !== 'string' ||
      body.contentVersion.trim() === ''
    ) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        '테스트 콘텐츠 버전을 확인해 주세요.',
        [
          {
            field: 'contentVersion',
            value: body.contentVersion,
            reason: 'INVALID_CONTENT_VERSION',
          },
        ],
      );
    }

    if (
      scenario === 'test-version-mismatch' ||
      body.contentVersion !== mockTestContent.contentVersion
    ) {
      return errorResponse(
        409,
        'TEST_CONTENT_VERSION_MISMATCH',
        '테스트가 업데이트되었습니다. 처음부터 다시 진행해 주세요.',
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

    return Response.json(mockTestResult);
  }

  return null;
}
