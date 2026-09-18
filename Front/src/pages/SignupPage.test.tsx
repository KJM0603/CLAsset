// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import AuthenticatedRoute from '@/features/auth/AuthenticatedRoute';
import GuestOnlyRoute from '@/features/auth/GuestOnlyRoute';
import { clearAuthSession } from '@/features/auth/session';
import { signup } from '@/features/auth/api';
import {
  diagnosisSignupState,
  readDiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';
import SignupPage, {
  validateSignup,
  type SignupValues,
} from '@/pages/SignupPage';

vi.mock('@/features/auth/api', () => ({ signup: vi.fn() }));

const signupMock = vi.mocked(signup);

const validValues: SignupValues = {
  email: 'user@example.com',
  nickname: '사용자',
  password: 'password',
  passwordConfirmation: 'password',
};

beforeEach(() => {
  clearAuthSession();
  signupMock.mockResolvedValue({
    userId: 7,
    nickname: '사용자',
    accessToken: 'token',
  });
});

afterEach(() => {
  cleanup();
  clearAuthSession();
  vi.clearAllMocks();
});

function ContinueProbe() {
  const { state } = useLocation();
  return <p>후속 작업: {readDiagnosisSignupIntent(state)?.action ?? '없음'}</p>;
}

function renderSignup(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/signup', state }]}>
      <AuthProvider>
        <Routes>
          <Route element={<GuestOnlyRoute />}>
            <Route path="/signup" element={<SignupPage />} />
          </Route>
          <Route element={<AuthenticatedRoute />}>
            <Route path="/auth/continue" element={<ContinueProbe />} />
          </Route>
          <Route path="/home" element={<p>홈 화면</p>} />
          <Route path="/login" element={<p>로그인 화면</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function submitValidSignup() {
  const user = userEvent.setup();
  await user.type(
    screen.getByPlaceholderText('user@example.com'),
    validValues.email,
  );
  await user.type(
    screen.getByPlaceholderText('2~10자로 입력해 주세요'),
    validValues.nickname,
  );
  await user.type(
    screen.getByPlaceholderText('비밀번호를 입력해 주세요'),
    validValues.password,
  );
  await user.type(
    screen.getByPlaceholderText('비밀번호를 다시 입력해 주세요'),
    validValues.passwordConfirmation,
  );
  await user.click(screen.getByRole('button', { name: '회원가입' }));
}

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

  it('일반 회원가입은 홈으로 이동한다', async () => {
    renderSignup();
    await submitValidSignup();

    expect(await screen.findByText('홈 화면')).toBeTruthy();
  });

  it('진단 결과의 임시 작업은 가입 성공 후에만 전달한다', async () => {
    renderSignup(diagnosisSignupState({ action: 'COMPLETE_CHAPTER_1' }));
    await submitValidSignup();

    expect(
      await screen.findByText('후속 작업: COMPLETE_CHAPTER_1'),
    ).toBeTruthy();
  });

  it('오답 후 가입 시 GuestOnlyRoute의 홈 이동보다 학습 작업을 우선한다', async () => {
    renderSignup(diagnosisSignupState({ action: 'START_LEARNING' }));
    await submitValidSignup();

    expect(await screen.findByText('후속 작업: START_LEARNING')).toBeTruthy();
    expect(screen.queryByText('홈 화면')).toBeNull();
  });
});
