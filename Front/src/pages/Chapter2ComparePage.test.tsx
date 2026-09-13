// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  readChapter2Draft,
  writeChapter2Draft,
} from '@/features/learning/chapter2Draft';
import {
  markChapterCompleted,
  readCompletedChapters,
} from '@/features/learning/completion';
import Chapter2ComparePage from './Chapter2ComparePage';

const allocation = { stock: 35, bond: 35, gold: 10, cash: 20 } as const;
const reasons = ['한 자산에 대한 집중을 줄이려 했다'];

beforeEach(() => {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  markChapterCompleted(7, 1);
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function setup(state?: unknown) {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/learning/chapters/2/compare', state }]}
    >
      <AuthProvider>
        <Routes>
          <Route
            path="/learning/chapters/2/compare"
            element={<Chapter2ComparePage />}
          />
          <Route path="/learning/chapters/2" element={<p>배분 설정 화면</p>} />
          <Route path="/learning/chapters/3" element={<p>Chapter 3 화면</p>} />
          <Route path="/home" element={<p>홈 화면</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Chapter 2 배분 비교 결과', () => {
  it('사용자 배분과 이유, 비교 A·B를 표시하고 모바일 탭을 전환한다', () => {
    setup({ allocation, reasons });
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '내 배분과 비교 A·B를 나란히 읽어볼게요',
      }),
    ).toBeTruthy();
    expect(
      screen.getAllByText('주식 35 · 채권 35 · 금 10 · 현금 20'),
    ).not.toHaveLength(0);
    expect(screen.getByText(`선택 이유 · ${reasons[0]}`)).toBeTruthy();
    expect(
      screen
        .getByRole('tab', { name: '내 배분' })
        .getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: '비교 A' }));
    expect(
      screen.getByRole('tab', { name: '비교 A' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      screen.getAllByText('주식 70 · 채권 15 · 금 5 · 현금 10'),
    ).not.toHaveLength(0);
  });

  it('새로고침해도 사용자별 임시 저장 배분을 복구한다', () => {
    writeChapter2Draft(7, {
      allocation,
      selectedReasons: reasons,
      customReasons: [],
    });
    setup();
    expect(readChapter2Draft(7)?.allocation).toEqual(allocation);
    expect(
      screen.getAllByText('주식 35 · 채권 35 · 금 10 · 현금 20'),
    ).not.toHaveLength(0);
  });

  it('유효한 배분이 없으면 배분 설정 화면으로 돌려보낸다', () => {
    setup();
    expect(screen.getByText('배분 설정 화면')).toBeTruthy();
  });

  it('Chapter 1을 수료하지 않았으면 홈으로 돌려보낸다', () => {
    localStorage.removeItem('classet.learning.completed-chapters.7');
    setup({ allocation, reasons });
    expect(screen.getByText('홈 화면')).toBeTruthy();
  });

  it('수료하면 일개미 팝업을 띄우고 Chapter 3을 연다', () => {
    setup({ allocation, reasons });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /일개미가 되었습니다/ }),
    ).toBeTruthy();
    expect(readCompletedChapters(7)).toEqual([1, 2]);
    fireEvent.click(screen.getByRole('link', { name: 'Chapter 3 시작하기' }));
    expect(screen.getByText('Chapter 3 화면')).toBeTruthy();
  });
});
