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

  it('reports an unreachable server for a 5xx without an API body', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response('', { status: 500 }));

    await expect(apiRequest('/api/test/content')).rejects.toMatchObject({
      status: 500,
      code: 'UNEXPECTED_RESPONSE',
      message: '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    });
  });

  it('keeps the generic message for a 4xx without an API body', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));

    await expect(apiRequest('/api/test/content')).rejects.toMatchObject({
      status: 404,
      code: 'UNEXPECTED_RESPONSE',
      message: '요청을 처리하지 못했습니다.',
    });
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
      contentVersion: 'v4',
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

  it('저장된 토큰을 전송하고 인증 만료 응답에서 세션을 삭제한다', async () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    localStorage.setItem(
      'classet.auth',
      JSON.stringify({
        userId: 1,
        nickname: '사용자',
        accessToken: 'access-token',
      }),
    );
    vi.stubGlobal('window', {
      localStorage,
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      Response.json(
        {
          status: 401,
          code: 'UNAUTHORIZED',
          message: '인증이 필요합니다.',
        },
        { status: 401 },
      ),
    );

    await expect(apiRequest('/api/protected')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer access-token');
    expect(localStorage.getItem('classet.auth')).toBeNull();
  });
});
