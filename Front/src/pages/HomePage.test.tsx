// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  getChapter1Content,
  getLearningProgress,
  getLearningStatus,
} from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';
import { mockLearningContent } from '@/mocks/data/learning';
import HomePage from '@/pages/HomePage';

vi.mock('@/features/learning/api');
beforeEach(() => {
  vi.mocked(getChapter1Content).mockResolvedValue(mockLearningContent);
  vi.mocked(getLearningProgress).mockResolvedValue({
    chapterId: 1,
    bundleId: null,
    pageId: null,
  });
  completed([]);
});

/** 서버가 돌려줄 수료 목록. 해금은 서버 규칙(직전 장 수료)으로 계산된다. */
function completed(chapters: number[]) {
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf(chapters));
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  localStorage.clear();
});

function signIn(userId: number) {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId, nickname: '지은', accessToken: 'token' }),
  );
}

function setup() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LearningStatusProvider>
          <HomePage />
        </LearningStatusProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('HomePage', () => {
  it('Chapter 1 제목은 서버가 준 값을 쓰고 조회 실패 시 기본 문구를 지킨다', async () => {
    signIn(1);
    vi.mocked(getChapter1Content).mockResolvedValue({
      ...mockLearningContent,
      title: '서버가 바꾼 제목',
    });
    setup();
    await waitFor(() =>
      expect(screen.getAllByText('서버가 바꾼 제목').length).toBeGreaterThan(0),
    );
    cleanup();
    vi.mocked(getChapter1Content).mockRejectedValue(new Error('일시 오류'));
    setup();
    await waitFor(() =>
      expect(
        screen.getAllByText('투자 판단에 필요한 기초 언어').length,
      ).toBeGreaterThan(0),
    );
  });
  it('초기 학습 잠금과 독립된 전략 실험실 진입을 제공한다', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthProvider>
          <LearningStatusProvider>
            <HomePage />
          </LearningStatusProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(markup).toContain('회원님');
    expect(markup).toContain('Chapter 1을 완료하면 열려요.');
    expect(markup).toContain('Chapter 2를 완료하면 열려요.');
    expect(markup).toContain('href="/rehearsal"');
    expect(markup).toContain('href="/learning"');
    expect(markup).toContain('href="/learning/chapters/1"');
    expect(markup).not.toContain('role="progressbar"');
    expect(markup.match(/<h1\b/g)).toHaveLength(1);
  });

  it('학습 이력이 있으면 이어서 학습할 묶음을 안내한다', async () => {
    vi.mocked(getLearningProgress).mockResolvedValue({
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-12',
    });
    setup();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /투자 공부를 이어가볼까요\?/,
      }),
    ).toBeTruthy();
    // 데스크톱 지도와 모바일 카드가 같은 내용을 보여준다.
    expect(screen.getAllByText('묶음 3 / 7')).toHaveLength(2);
    expect(
      screen.getAllByRole('link', { name: '이어서 학습하기' }),
    ).toHaveLength(2);
    expect(screen.queryByRole('link', { name: '학습 시작하기' })).toBeNull();
  });

  it('학습 이력이 없거나 조회에 실패하면 시작 화면을 유지한다', async () => {
    setup();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /투자 공부를 시작해볼까요\?/,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    cleanup();

    vi.mocked(getLearningProgress).mockRejectedValue(new Error('일시 오류'));
    setup();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /투자 공부를 시작해볼까요\?/,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('캐시가 있으면 응답 전에도 첫 렌더부터 이어가기 문구를 보여준다', () => {
    signIn(7);
    localStorage.setItem(
      'classet.home.resume',
      JSON.stringify({ userId: 7, bundle: 4 }),
    );
    vi.mocked(getLearningProgress).mockResolvedValue({
      chapterId: 1,
      bundleId: 'C1-B04',
      pageId: 'C1-16',
    });
    setup();
    // await 없이 확인해 진도 응답 전 첫 렌더 상태를 본다.
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /투자 공부를 이어가볼까요\?/,
      }),
    ).toBeTruthy();
    expect(screen.getAllByText('묶음 4 / 7')).toHaveLength(2);
  });

  it('다른 사용자의 캐시는 사용하지 않는다', () => {
    signIn(7);
    localStorage.setItem(
      'classet.home.resume',
      JSON.stringify({ userId: 8, bundle: 4 }),
    );
    setup();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /투자 공부를 시작해볼까요\?/,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('Chapter 1이 아닌 저장 위치는 Chapter 1 진도로 표시하지 않는다', async () => {
    vi.mocked(getLearningProgress).mockResolvedValue({
      chapterId: 2,
      bundleId: 'C2-B01',
      pageId: 'C2-01',
    });
    setup();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /투자 공부를 시작해볼까요\?/,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('묶음 1 / 7')).toBeNull();
  });

  it('Chapter 1 수료 사용자는 Chapter 2를 시작할 수 있다', async () => {
    signIn(7);
    completed([1]);
    setup();
    // 서버 응답 전에는 잠금으로 그리고, 응답이 오면 열린다.
    expect(screen.getAllByText('Chapter 1을 완료하면 열려요.')).toHaveLength(2);
    await waitFor(() =>
      expect(screen.queryByText('Chapter 1을 완료하면 열려요.')).toBeNull(),
    );
    expect(
      screen
        .getAllByRole('link', { name: '학습 시작하기' })
        .filter((link) => link.getAttribute('href') === '/learning/chapters/2'),
    ).toHaveLength(2);
    expect(getLearningStatus).toHaveBeenCalledTimes(1);
  });

  it('Chapter 2까지 수료한 사용자는 Chapter 3을 시작할 수 있다', async () => {
    signIn(7);
    completed([1, 2]);
    setup();
    await waitFor(() =>
      expect(screen.queryByText('Chapter 2를 완료하면 열려요.')).toBeNull(),
    );
    expect(
      screen
        .getAllByRole('link', { name: '학습 시작하기' })
        .filter((link) => link.getAttribute('href') === '/learning/chapters/3'),
    ).toHaveLength(2);
  });

  it('학습 상태 조회에 실패하면 안내와 함께 다시 시도할 수 있다', async () => {
    signIn(7);
    vi.mocked(getLearningStatus)
      .mockRejectedValueOnce(new Error('상태 서버 오류'))
      .mockResolvedValueOnce(learningStatusOf([1]));
    setup();
    expect(
      await screen.findByText('학습 상태를 불러오지 못했어요'),
    ).toBeTruthy();
    screen.getByRole('button', { name: '다시 시도' }).click();
    await waitFor(() =>
      expect(screen.queryByText('학습 상태를 불러오지 못했어요')).toBeNull(),
    );
    expect(screen.queryByText('Chapter 1을 완료하면 열려요.')).toBeNull();
  });
});

describe('학습 단계 지도', () => {
  const mapAlt = () =>
    (screen.getByRole('img', { name: /단계의 학습 지도/ }) as HTMLImageElement)
      .alt;

  it('수료한 챕터 수에 따라 캐릭터 단계가 바뀐다', async () => {
    signIn(7);
    for (const [chapters, name] of [
      [[], '알'],
      [[1], '작은 개미'],
      [[1, 2], '일개미'],
      [[1, 2, 3], '여왕개미'],
    ] as const) {
      completed([...chapters]);
      setup();
      await waitFor(() => expect(mapAlt()).toBe(`${name} 단계의 학습 지도`));
      cleanup();
    }
  });

  it('로그인하지 않았으면 상태를 조회하지 않고 알 단계로 보여준다', () => {
    setup();
    expect(mapAlt()).toBe('알 단계의 학습 지도');
    expect(getLearningStatus).not.toHaveBeenCalled();
  });

  it('Chapter 3까지 수료하면 세 카드 모두 수료로 표시한다', async () => {
    signIn(7);
    completed([1, 2, 3]);
    setup();

    await waitFor(() => expect(screen.getAllByText('수료')).toHaveLength(6));
  });
});
