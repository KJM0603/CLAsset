import { describe, expect, it } from 'vitest';
import { handleMockRequest } from '@/mocks/handlers';

const apiOrigin = 'http://localhost';

function postAuth(path: 'login' | 'signup', body: unknown) {
  return handleMockRequest(
    new Request(`${apiOrigin}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    '',
  );
}

describe('auth API handlers', () => {
  it('로그인 성공 응답을 반환한다', async () => {
    const response = await postAuth('login', {
      email: 'user@example.com',
      password: 'password',
    });

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual({
      userId: 1,
      nickname: '테스트 사용자',
      accessToken: 'mock-access-token',
    });
  });

  it('회원가입 닉네임을 성공 응답에 반영한다', async () => {
    const response = await postAuth('signup', {
      email: 'user@example.com',
      nickname: '새사용자',
      password: 'password',
    });

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toMatchObject({
      nickname: '새사용자',
      accessToken: 'mock-access-token',
    });
  });

  it('잘못된 요청 본문은 400으로 거절한다', async () => {
    const response = await postAuth('login', { email: 'user@example.com' });

    expect(response?.status).toBe(400);
    await expect(response?.json()).resolves.toMatchObject({
      code: 'INVALID_REQUEST',
    });
  });
});
