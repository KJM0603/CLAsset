import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/api/client';
import {
  clearSessionExpired,
  wasSessionExpired,
} from '@/features/auth/session';
import { getTestContent, submitTestAnswers } from '@/features/diagnosis/api';

const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  fetchMock.mockReset();
  clearSessionExpired();
  vi.unstubAllGlobals();
});

/** 로그인해 둔 브라우저 저장소 흉내. 401을 만나면 여기서 세션이 지워져야 한다. */
function storageWithSession() {
  const values = new Map<string, string>([
    [
      'classet.auth',
      JSON.stringify({
        userId: 1,
        nickname: '사용자',
        accessToken: 'access-token',
      }),
    ],
  ]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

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
    expect(wasSessionExpired()).toBe(true);
  });

  /*
   * 프록시나 게이트웨이가 만든 401에는 본문이 없어 코드가 비어 있다. 코드 문자열로만 보면
   * 세션이 남아, 로그인된 것처럼 보이는데 모든 요청이 실패하는 상태에 갇힌다.
   */
  it('본문 없는 401에서도 세션을 지운다', async () => {
    const localStorage = storageWithSession();
    vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn() });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    await expect(apiRequest('/api/protected')).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });

    expect(localStorage.getItem('classet.auth')).toBeNull();
    expect(wasSessionExpired()).toBe(true);
  });

  it('로그인 실패의 401은 만료로 알리지 않는다', async () => {
    // 쓰던 세션이 없다. 여기서 만료라고 알리면 비밀번호를 틀린 사람에게 엉뚱한 안내가 뜬다.
    const values = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      Response.json(
        {
          status: 401,
          code: 'AUTH_INVALID_CREDENTIALS',
          message: '이메일 또는 비밀번호가 올바르지 않습니다.',
        },
        { status: 401 },
      ),
    );

    await expect(apiRequest('/api/auth/login')).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });

    expect(wasSessionExpired()).toBe(false);
  });
});
