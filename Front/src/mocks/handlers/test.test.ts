import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupServer } from 'msw/node';
import { mockTestContent, mockTestResult } from '@/mocks/data/test';
import { testHandlers } from '@/mocks/handlers/test';
import { getMockScenario } from '@/mocks/scenario';

const server = setupServer(...testHandlers);
const apiOrigin = 'http://localhost';
const validAnswers = mockTestContent.questions.map((question) => ({
  questionId: question.id,
  responseId: question.responses[0].id,
}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.stubGlobal('location', new URL(apiOrigin));
  vi.stubGlobal('window', { location: { search: '' } });
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

describe('test API handlers', () => {
  it('returns all eight questions', async () => {
    const response = await fetch(`${apiOrigin}/api/test/content`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(mockTestContent);
  });

  it('returns a result for a valid submission', async () => {
    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: mockTestContent.testVersion,
        answers: validAnswers,
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(mockTestResult);
  });

  it('returns details for invalid answers', async () => {
    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: mockTestContent.testVersion,
        answers: [],
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toMatchObject({
      status: 400,
      code: 'INVALID_REQUEST',
    });
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'INVALID_ANSWER_COUNT' }),
        expect.objectContaining({ reason: 'MISSING_QUESTION' }),
      ]),
    );
  });

  it('returns null as the value of a missing field', async () => {
    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: validAnswers }),
    });
    const body = await response.json();

    expect(body.details).toContainEqual({
      field: 'testVersion',
      value: null,
      reason: 'INVALID_TEST_VERSION',
    });
  });

  it('rejects duplicate questions', async () => {
    const answers = validAnswers.map((answer) => ({ ...answer }));
    answers[7] = { ...answers[0] };

    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: mockTestContent.testVersion,
        answers,
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(400);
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

    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: mockTestContent.testVersion,
        answers,
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'QUESTION_NOT_FOUND' }),
      ]),
    );
  });

  it('rejects a response that belongs to another question', async () => {
    const answers = validAnswers.map((answer) => ({ ...answer }));
    answers[0] = {
      questionId: 'TQ-01',
      responseId: 'TQ-02-R01',
    };

    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: mockTestContent.testVersion,
        answers,
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'RESPONSE_NOT_FOUND' }),
      ]),
    );
  });

  it('rejects a stale test version', async () => {
    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testVersion: 'stale-version',
        answers: validAnswers,
      }),
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      status: 409,
      code: 'TEST_VERSION_MISMATCH',
    });
  });

  it('reproduces a result server error', async () => {
    vi.stubGlobal('window', {
      location: { search: '?mockScenario=result-error' },
    });

    const response = await fetch(`${apiOrigin}/api/test/result`, {
      method: 'POST',
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });
  });
});

describe('getMockScenario', () => {
  it('selects supported scenarios and ignores unknown values', () => {
    expect(getMockScenario('?mockScenario=content-delay')).toBe(
      'content-delay',
    );
    expect(getMockScenario('?mockScenario=unknown')).toBeNull();
  });
});
