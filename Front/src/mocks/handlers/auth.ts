import type { ApiErrorResponse } from '@/api/types';
import type { AuthResponse } from '@/features/auth/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidRequest() {
  const body: ApiErrorResponse = {
    status: 400,
    code: 'INVALID_REQUEST',
    message: '입력값을 확인해 주세요.',
  };
  return Response.json(body, { status: 400 });
}

/** 목이 담당하지 않는 요청은 null을 반환해 실제 프록시로 넘긴다. */
export async function handleAuthRequest(
  request: Request,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const isLogin = pathname === '/api/auth/login';
  const isSignup = pathname === '/api/auth/signup';

  if (request.method !== 'POST' || (!isLogin && !isSignup)) {
    return null;
  }

  const body: unknown = await request.json().catch(() => null);
  if (
    !isRecord(body) ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string' ||
    (isSignup && typeof body.nickname !== 'string')
  ) {
    return invalidRequest();
  }

  const response: AuthResponse = {
    userId: 1,
    nickname: isSignup ? String(body.nickname) : '테스트 사용자',
    accessToken: 'mock-access-token',
  };
  return Response.json(response);
}
