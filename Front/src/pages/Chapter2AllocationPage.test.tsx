// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import Chapter2AllocationPage from './Chapter2AllocationPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';

vi.mock('@/features/learning/api');

beforeEach(() => {
  window.localStorage.setItem(
    'classet.auth',
    JSON.stringify({
      userId: 1,
      nickname: '테스트 사용자',
      accessToken: 'test-token',
    }),
  );
  window.sessionStorage.clear();
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

function CurrentPath() {
  return <output aria-label="현재 주소">{useLocation().pathname}</output>;
}

/** 서버 학습 상태를 확인한 뒤 화면이 그려지므로 제목이 나올 때까지 기다린다. */
async function setup() {
  const view = render(
    <AuthProvider>
      <LearningStatusProvider>
        <MemoryRouter initialEntries={['/learning/chapters/2']}>
          <Routes>
            <Route
              path="/learning/chapters/2"
              element={<Chapter2AllocationPage />}
            />
            <Route
              path="/learning/chapters/2/compare"
              element={<CurrentPath />}
            />
          </Routes>
        </MemoryRouter>
      </LearningStatusProvider>
    </AuthProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  return view;
}

describe('Chapter 2 자산 배분', () => {
  it('합계와 이유를 검증하고 유효한 배분만 결과 화면으로 전달한다', async () => {
    await setup();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '전체 돈 100%를 네 자산에 나눠보세요',
      }),
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1 }),
    );
    expect(window.scrollTo).toHaveBeenCalledWith({
      top: 0,
      behavior: 'instant',
    });
    const next = screen.getByRole('button', { name: '배분 결과 확인하기' });
    expect((next as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('주식 비중'), {
      target: { value: '30' },
    });
    expect(screen.getByText('10% 부족')).toBeTruthy();
    expect((next as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('주식 비중 숫자 입력'), {
      target: { value: '120' },
    });
    expect(
      (screen.getByLabelText('주식 비중 숫자 입력') as HTMLInputElement).value,
    ).toBe('100');

    fireEvent.change(screen.getByLabelText('주식 비중'), {
      target: { value: '40' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: '이자와 상환 약속이 있는 자산을 함께 담았다',
      }),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: '한 자산에 대한 집중을 줄이려 했다',
      }),
    );
    expect(screen.getByText('이유를 하나 이상 선택해 주세요.')).toBeTruthy();
    expect((next as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '+ 직접 입력' }));
    fireEvent.change(screen.getByLabelText('배분 이유 직접 입력'), {
      target: { value: '  변동성을 나누고 싶다  ' },
    });
    fireEvent.keyDown(screen.getByLabelText('배분 이유 직접 입력'), {
      key: 'Enter',
      isComposing: true,
    });
    expect(
      screen.queryByRole('button', { name: '변동성을 나누고 싶다' }),
    ).toBeNull();
    fireEvent.keyDown(screen.getByLabelText('배분 이유 직접 입력'), {
      key: 'Enter',
    });
    expect(
      screen.getByRole('button', { name: '변동성을 나누고 싶다' }),
    ).toBeTruthy();
    expect((next as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('금 비중'), {
      target: { value: '15' },
    });
    fireEvent.change(screen.getByLabelText('현금 비중'), {
      target: { value: '15' },
    });
    fireEvent.click(next);
    expect(screen.getByLabelText('현재 주소').textContent).toBe(
      '/learning/chapters/2/compare',
    );

    cleanup();
    await setup();
    expect((screen.getByLabelText('금 비중') as HTMLInputElement).value).toBe(
      '15',
    );
    expect(
      screen.getByRole('button', { name: '변동성을 나누고 싶다' }),
    ).toBeTruthy();
  });
});
