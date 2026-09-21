// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  clearSessionExpired,
  markSessionExpired,
} from '@/features/auth/session';
import LoginPage from '@/pages/LoginPage';

afterEach(() => {
  clearSessionExpired();
  cleanup();
});

const NOTICE = /로그인 시간이 지나 자동으로 로그아웃됐어요/;

function open() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

it('세션이 끊겨 밀려왔으면 왜 나왔는지 알려 준다', () => {
  markSessionExpired();
  open();

  expect(screen.getByRole('status').textContent).toMatch(NOTICE);
});

it('그냥 로그인하러 왔으면 안내하지 않는다', () => {
  open();

  expect(screen.queryByRole('status')).toBeNull();
});

it('한 번 보여 준 뒤에는 다시 뜨지 않는다', () => {
  markSessionExpired();
  open();
  expect(screen.getByRole('status')).toBeTruthy();
  cleanup();

  // 로그인하지 않고 다른 화면을 돌다 돌아온 경우. 지난 안내가 남아 있으면 안 된다.
  open();

  expect(screen.queryByRole('status')).toBeNull();
});
