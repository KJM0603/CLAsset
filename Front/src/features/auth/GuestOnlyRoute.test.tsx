// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import GuestOnlyRoute from './GuestOnlyRoute';
import { redirectAfterLoginState } from './redirectAfterLogin';
import { saveAuthSession } from './session';
import { AuthProvider } from './AuthProvider';
import { diagnosisSignupState } from '@/features/diagnosis/signupIntent';

afterEach(() => {
  window.localStorage.clear();
  cleanup();
});

function open(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <AuthProvider>
        <Routes>
          <Route element={<GuestOnlyRoute />}>
            <Route path="login" element={<h1>로그인</h1>} />
          </Route>
          <Route path="home" element={<h1>홈</h1>} />
          <Route path="auth/continue" element={<h1>진단 이어가기</h1>} />
          <Route
            path="rehearsal/result/:id"
            element={<h1>전략 실험실 결과</h1>}
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function login() {
  saveAuthSession({ userId: 1, nickname: '테스터', accessToken: 'token' });
}

it('로그인하지 않았으면 로그인 화면을 그대로 보여 준다', () => {
  open(null);

  expect(screen.getByRole('heading', { name: '로그인' })).toBeTruthy();
});

it('실어 온 자리가 없으면 홈으로 보낸다', () => {
  login();
  open(null);

  expect(screen.getByRole('heading', { name: '홈' })).toBeTruthy();
});

/*
 * 로그인에 성공하면 세션이 먼저 들어오고 주소는 아직 /login이라 이 가드가 한 번 돌아 버린다.
 * 로그인 화면만 고쳐 두면 여기서 홈으로 가로채 간다.
 */
it('보호된 화면에서 밀려온 자리를 기억해 그리로 보낸다', () => {
  login();
  open(
    redirectAfterLoginState({ pathname: '/rehearsal/result/12', search: '' }),
  );

  expect(
    screen.getByRole('heading', { name: '전략 실험실 결과' }),
  ).toBeTruthy();
});

it('진단 회원가입 흐름은 그대로 이어 간다', () => {
  login();
  open(diagnosisSignupState({ action: 'START_LEARNING' }));

  expect(screen.getByRole('heading', { name: '진단 이어가기' })).toBeTruthy();
});

it('앱 밖을 가리키는 자리는 무시하고 홈으로 보낸다', () => {
  login();
  open({ redirectAfterLogin: '//evil.test' });

  expect(screen.getByRole('heading', { name: '홈' })).toBeTruthy();
});
