import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import SignupPage, {
  validateSignup,
  type SignupValues,
} from '@/pages/SignupPage';

const validValues: SignupValues = {
  email: 'user@example.com',
  nickname: '사용자',
  password: 'password',
  passwordConfirmation: 'password',
};

describe('validateSignup', () => {
  it('백엔드 회원가입 입력 규칙과 비밀번호 확인을 검사한다', () => {
    expect(validateSignup(validValues)).toEqual({});
    expect(
      validateSignup({
        email: 'invalid-email',
        nickname: '가',
        password: 'short',
        passwordConfirmation: 'different',
      }),
    ).toEqual({
      email: '올바른 이메일 형식으로 입력해 주세요.',
      nickname: '닉네임은 2자 이상 10자 이하로 입력해 주세요.',
      password: '비밀번호는 8자 이상 입력해 주세요.',
      passwordConfirmation: '비밀번호가 일치하지 않습니다.',
    });
  });
});

describe('SignupPage', () => {
  it('회원가입 필드와 로그인 링크를 제공한다', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthProvider>
          <SignupPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(markup).toContain('name="nickname"');
    expect(markup.match(/autoComplete="new-password"/g)).toHaveLength(2);
    expect(markup).toContain('href="/login"');
  });
});
