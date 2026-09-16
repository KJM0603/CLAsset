// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  readChapter2Draft,
  writeChapter2Draft,
} from '@/features/learning/chapter2Draft';
import { completeChapter, getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';
import Chapter2ComparePage from './Chapter2ComparePage';

vi.mock('@/features/learning/api');

const allocation = { stock: 35, bond: 35, gold: 10, cash: 20 } as const;
const reasons = ['한 자산에 대한 집중을 줄이려 했다'];

beforeEach(() => {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 2,
    completed: true,
  });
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
        <LearningStatusProvider>
          <Routes>
            <Route
              path="/learning/chapters/2/compare"
              element={<Chapter2ComparePage />}
            />
            <Route
              path="/learning/chapters/2"
              element={<p>배분 설정 화면</p>}
            />
            <Route
              path="/learning/chapters/3"
              element={<p>Chapter 3 화면</p>}
            />
            <Route path="/home" element={<p>홈 화면</p>} />
          </Routes>
        </LearningStatusProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Chapter 2 배분 비교 결과', () => {
  it('사용자 배분과 이유, 비교 A·B를 표시하고 모바일 탭을 전환한다', async () => {
    setup({ allocation, reasons });
    expect(
      await screen.findByRole('heading', {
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

  it('새로고침해도 사용자별 임시 저장 배분을 복구한다', async () => {
    writeChapter2Draft(7, {
      allocation,
      selectedReasons: reasons,
      customReasons: [],
    });
    setup();
    expect(readChapter2Draft(7)?.allocation).toEqual(allocation);
    expect(
      await screen.findAllByText('주식 35 · 채권 35 · 금 10 · 현금 20'),
    ).not.toHaveLength(0);
  });

  it('유효한 배분이 없으면 배분 설정 화면으로 돌려보낸다', async () => {
    setup();
    expect(await screen.findByText('배분 설정 화면')).toBeTruthy();
  });

  it('서버 상태에서 Chapter 2가 잠겨 있으면 홈으로 돌려보낸다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([]));
    setup({ allocation, reasons });
    expect(await screen.findByText('홈 화면')).toBeTruthy();
  });

  it('수료를 서버에 저장한 뒤 일개미 팝업을 띄우고 Chapter 3을 연다', async () => {
    setup({ allocation, reasons });
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /일개미가 되었습니다/ }),
    ).toBeTruthy();
    expect(completeChapter).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getByRole('link', { name: 'Chapter 3 시작하기' }));
    expect(screen.getByText('Chapter 3 화면')).toBeTruthy();
  });

  it('이미 수료한 장은 서버에 다시 저장하지 않고 팝업만 연다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
    setup({ allocation, reasons });
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(completeChapter).not.toHaveBeenCalled();
  });

  it('수료 저장에 실패하면 팝업을 열지 않고 안내한다', async () => {
    vi.mocked(completeChapter).mockRejectedValue(new Error('저장 서버 오류'));
    setup({ allocation, reasons });
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      '저장 서버 오류 다시 시도해 주세요.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
