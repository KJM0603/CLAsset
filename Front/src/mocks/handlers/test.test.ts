import { describe, expect, it } from 'vitest';
import { mockTestContent, mockTestResult } from '@/mocks/data/test';
import { handleMockRequest } from '@/mocks/handlers';
import { getMockScenario } from '@/mocks/scenario';

const apiOrigin = 'http://localhost';
const validAnswers = mockTestContent.questions.map((question) => ({
  questionId: question.id,
  responseId: question.responses[0].id,
}));

function getContent(pageSearch = '') {
  return handleMockRequest(
    new Request(`${apiOrigin}/api/test/content`),
    pageSearch,
  );
}

function postResult(body: unknown, pageSearch = '') {
  return handleMockRequest(
    new Request(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    pageSearch,
  );
}

describe('test API handlers', () => {
  it('returns all eight questions', async () => {
    const response = await getContent();

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual(mockTestContent);
  });

  it('leaves requests it does not handle to the real proxy', async () => {
    const unknownPath = await handleMockRequest(
      new Request(`${apiOrigin}/api/learning/progress`),
      '',
    );
    const wrongMethod = await handleMockRequest(
      new Request(`${apiOrigin}/api/test/content`, { method: 'POST' }),
      '',
    );

    expect(unknownPath).toBeNull();
    expect(wrongMethod).toBeNull();
  });

  it('returns a result for a valid submission', async () => {
    const response = await postResult({ answers: validAnswers });

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual(mockTestResult);
  });

  it('returns details for invalid answers', async () => {
    const response = await postResult({ answers: [] });
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toMatchObject({ status: 400, code: 'INVALID_REQUEST' });
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'INVALID_ANSWER_COUNT' }),
        expect.objectContaining({ reason: 'MISSING_QUESTION' }),
      ]),
    );
  });

  it('returns null as the value of a missing field', async () => {
    const response = await postResult({});
    const body = await response?.json();

    expect(body.details).toContainEqual({
      field: 'answers',
      value: null,
      reason: 'INVALID_ANSWERS',
    });
  });

  it('rejects duplicate questions', async () => {
    const answers = validAnswers.map((answer) => ({ ...answer }));
    answers[7] = { ...answers[0] };

    const response = await postResult({ answers });
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'DUPLICATE_QUESTION' }),
        expect.objectContaining({ reason: 'MISSING_QUESTION' }),
      ]),
    );
  });

  it('rejects an unknown question', async () => {
    const answers = validAnswers.map((answer) => ({ ...answer }));
    answers[7] = { questionId: 'TQ-99', responseId: 'TQ-99-R01' };

    const response = await postResult({ answers });
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'QUESTION_NOT_FOUND' }),
      ]),
    );
  });

  it('rejects a response that belongs to another question', async () => {
    const answers = validAnswers.map((answer) => ({ ...answer }));
    answers[0] = { questionId: 'TQ-01', responseId: 'TQ-02-R01' };

    const response = await postResult({ answers });
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'RESPONSE_NOT_FOUND' }),
      ]),
    );
  });

  it('reproduces a content server error from the page query', async () => {
    const response = await getContent('?mockScenario=content-error');

    expect(response?.status).toBe(500);
    await expect(response?.json()).resolves.toMatchObject({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  it('reproduces a result server error from the page query', async () => {
    const response = await postResult(
      { answers: validAnswers },
      '?mockScenario=result-error',
    );

    expect(response?.status).toBe(500);
    await expect(response?.json()).resolves.toMatchObject({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  it('leaves the other endpoint untouched for a targeted scenario', async () => {
    const response = await getContent('?mockScenario=result-error');

    expect(response?.status).toBe(200);
  });
});

describe('getMockScenario', () => {
  it('selects supported scenarios and ignores unknown values', () => {
    expect(getMockScenario('?mockScenario=content-delay')).toBe(
      'content-delay',
    );
    expect(getMockScenario('?mockScenario=unknown')).toBeNull();
    expect(getMockScenario('')).toBeNull();
  });
});
