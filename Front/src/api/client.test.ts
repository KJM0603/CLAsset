import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/api/client';
import { getTestContent, submitTestAnswers } from '@/features/diagnosis/api';

const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('returns an unwrapped JSON body', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(Response.json({ questions: [] }));

    await expect(apiRequest('/api/test/content')).resolves.toEqual({
      questions: [],
    });
  });

  it('returns undefined for a 204 response', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(apiRequest('/api/empty')).resolves.toBeUndefined();
  });

  it('preserves the structured API error', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      Response.json(
        {
          status: 400,
          code: 'INVALID_REQUEST',
          message: '요청을 확인해 주세요.',
          details: [
            { field: 'answers', value: 7, reason: 'INVALID_ANSWER_COUNT' },
          ],
        },
        { status: 400 },
      ),
    );

    await expect(apiRequest('/api/test/result')).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'INVALID_REQUEST',
      details: [{ field: 'answers', value: 7, reason: 'INVALID_ANSWER_COUNT' }],
    } satisfies Partial<ApiError>);
  });

  it('normalizes a network failure', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(apiRequest('/api/test/content')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('uses the test API paths and serializes the submit body', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({})));

    await getTestContent();
    const request = {
      testVersion: 'test-2026-09-07.v1',
      answers: [{ questionId: 'TQ-01', responseId: 'TQ-01-R02' }],
    };
    await submitTestAnswers(request);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/test/content');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/test/result');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify(request),
    });
  });
});
