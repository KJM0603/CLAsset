import type { ApiErrorDetail, ApiErrorResponse } from '@/api/types';
import { clearAuthSession, loadAuthSession } from '@/features/auth/session';

export interface ApiRequestInit extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorDetail[];

  constructor(response: ApiErrorResponse, options?: ErrorOptions) {
    super(response.message, options);
    this.name = 'ApiError';
    this.status = response.status;
    this.code = response.code;
    this.details = response.details;
  }
}

/**
 * API 오류 본문이 없는 응답은 서버가 아니라 프록시나 게이트웨이가 만든 것이다.
 * 5xx는 서버에 닿지 못한 상황이라 네트워크 실패와 같은 문구로 안내한다.
 */
function fallbackMessage(status: number) {
  return status >= 500
    ? '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'
    : '요청을 처리하지 못했습니다.';
}

function toApiError(response: Response, body: unknown): ApiError {
  const error = body as Partial<ApiErrorResponse> | null;

  return new ApiError({
    status: response.status,
    code: typeof error?.code === 'string' ? error.code : 'UNEXPECTED_RESPONSE',
    message:
      typeof error?.message === 'string'
        ? error.message
        : fallbackMessage(response.status),
    ...(Array.isArray(error?.details) ? { details: error.details } : {}),
  });
}

export async function apiRequest<T>(
  path: string,
  init: ApiRequestInit = {},
): Promise<T> {
  if (!path.startsWith('/api/')) {
    throw new TypeError('API 경로는 /api/로 시작해야 합니다.');
  }

  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  const accessToken = loadAuthSession()?.accessToken;
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;

  try {
    response = await fetch(path, {
      ...init,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new ApiError(
      {
        status: 0,
        code: 'NETWORK_ERROR',
        message: '서버에 연결할 수 없습니다.',
      },
      { cause: error },
    );
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const apiError = toApiError(response, body);
    if (apiError.code === 'UNAUTHORIZED') {
      clearAuthSession();
    }
    throw apiError;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
