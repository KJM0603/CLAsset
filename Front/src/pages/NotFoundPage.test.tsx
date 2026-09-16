// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import NotFoundPage from './NotFoundPage';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function setup() {
  render(
    <MemoryRouter initialEntries={['/no-such-page']}>
      <AuthProvider>
        <NotFoundPage />
      </AuthProvider>
    </MemoryRouter>,
  );
  return screen.getByRole('link', { name: '홈으로 돌아가기' });
}

it('로그인 사용자는 학습 지도 홈으로, 비로그인은 랜딩으로 돌려보낸다', () => {
  expect(setup().getAttribute('href')).toBe('/');
  cleanup();

  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  expect(setup().getAttribute('href')).toBe('/home');
});
