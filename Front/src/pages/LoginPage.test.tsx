import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import LoginPage, { validateLogin } from '@/pages/LoginPage';

describe('validateLogin', () => {
  it('이메일 형식과 필수 비밀번호를 검사한다', () => {
    expect(
      validateLogin({ email: 'user@example.com', password: 'password' }),
    ).toEqual({});
    expect(validateLogin({ email: 'invalid-email', password: '' })).toEqual({
      email: '올바른 이메일 형식으로 입력해 주세요.',
      password: '비밀번호를 입력해 주세요.',
    });
  });
});

describe('LoginPage', () => {
  it('로그인 폼과 회원가입 링크를 제공한다', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(markup).toContain('<h1');
    expect(markup).toContain('type="email"');
    expect(markup).toContain('autoComplete="current-password"');
    expect(markup).toContain('href="/signup"');
  });
});
