import { afterEach, describe, expect, it, vi } from 'vitest';
import { login, signup } from '@/features/auth/api';

const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('auth API', () => {
  it('로그인과 회원가입 요청을 백엔드 계약에 맞게 전송한다', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        Response.json({
          userId: 1,
          nickname: '사용자',
          accessToken: 'access-token',
        }),
      ),
    );

    const loginRequest = {
      email: 'user@example.com',
      password: 'password',
    };
    const signupRequest = { ...loginRequest, nickname: '사용자' };

    await login(loginRequest);
    await signup(signupRequest);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/login');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify(loginRequest),
    });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/auth/signup');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify(signupRequest),
    });
  });

  it('로그인 실패 오류 코드를 보존한다', async () => {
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

    await expect(
      login({ email: 'user@example.com', password: 'wrong-password' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID_CREDENTIALS',
    });
  });
});
