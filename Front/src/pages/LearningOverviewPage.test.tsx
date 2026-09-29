// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  getChapter1Content,
  getChapter2Situations,
  getLearningProgress,
  getLearningStatus,
} from '@/features/learning/api';
import { mockChapter2Situations } from '@/mocks/data/chapter2';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { mockLearningContent } from '@/mocks/data/learning';
import { learningStatusOf } from '@/mocks/handlers/learning';
import LearningOverviewPage from './LearningOverviewPage';

vi.mock('@/features/learning/api');

beforeEach(() => {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  vi.mocked(getChapter1Content).mockResolvedValue(mockLearningContent);
  vi.mocked(getLearningProgress).mockResolvedValue({
    chapterId: 1,
    bundleId: null,
    pageId: null,
  });
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([]));
  vi.mocked(getChapter2Situations).mockResolvedValue(mockChapter2Situations);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  localStorage.clear();
});

function setup() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LearningStatusProvider>
          <LearningOverviewPage />
        </LearningStatusProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('LearningOverviewPage', () => {
  it('학습 콘텐츠와 진도 API를 연결해 초기 과정을 보여준다', async () => {
    setup();

    expect(
      await screen.findByRole('heading', { level: 1, name: '나의 투자 학습' }),
    ).toBeTruthy();
    expect(getChapter1Content).toHaveBeenCalledOnce();
    expect(getLearningProgress).toHaveBeenCalledOnce();
    expect(screen.getByAltText('알 캐릭터')).toBeTruthy();
    expect(screen.getAllByText('잠김')).toHaveLength(2);
    expect(
      screen
        .getAllByRole('link', { name: '학습 시작하기' })
        .every(
          (link) => link.getAttribute('href') === '/learning/chapters/1/C1-01',
        ),
    ).toBe(true);
  });

  it('서버의 마지막 Chapter 1 위치로 이어간다', async () => {
    vi.mocked(getLearningProgress).mockResolvedValue({
      chapterId: 1,
      bundleId: 'C1-B02',
      pageId: 'C1-09',
    });
    setup();

    const links = await screen.findAllByRole('link', {
      name: '이어서 학습하기',
    });
    expect(links).toHaveLength(2);
    expect(
      links.every(
        (link) => link.getAttribute('href') === '/learning/chapters/1/C1-09',
      ),
    ).toBe(true);
    expect(
      screen.getByText(/금리와 채권 · 확인: 금리와 채권 가격 읽기/),
    ).toBeTruthy();
  });

  it('진도 조회에 실패해도 첫 학습 화면으로 진입할 수 있다', async () => {
    vi.mocked(getLearningProgress).mockRejectedValue(new Error('일시 오류'));
    setup();

    expect(
      await screen.findByRole('heading', { level: 1, name: '나의 투자 학습' }),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen
        .getAllByRole('link', { name: '학습 시작하기' })[0]
        .getAttribute('href'),
    ).toBe('/learning/chapters/1');
  });

  it('진도 조회가 늦으면 안전한 이어가기 경로로 연다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getLearningProgress).mockReturnValue(new Promise(() => {}));
      setup();

      expect(
        screen.getByText('나의 학습 과정을 불러오는 중이에요'),
      ).toBeTruthy();
      await vi.advanceTimersByTimeAsync(5000);
      await screen.findByRole('heading', { level: 1, name: '나의 투자 학습' });
      expect(
        screen
          .getAllByRole('link', { name: '학습 시작하기' })[0]
          .getAttribute('href'),
      ).toBe('/learning/chapters/1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Chapter 1 응답한 확인 문제 수를 표시한다', async () => {
    const content: typeof mockLearningContent = JSON.parse(
      JSON.stringify(mockLearningContent),
    );
    const quiz = content.bundles[0].pages[3].elements.find(
      (e) => e.type === 'QUIZ',
    )!;
    quiz.selectedOptionId = quiz.options[0].optionId;
    vi.mocked(getChapter1Content).mockResolvedValue(content);
    setup();

    expect(await screen.findByText('1 / 7 문제')).toBeTruthy();
    expect(screen.getByText('1. 돈의 가치·물가·금리')).toBeTruthy();
  });

  it('수료 상태에 따라 다음 챕터와 캐릭터 단계를 연다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    localStorage.setItem(
      'classet.learning.chapter2-cleared.7',
      JSON.stringify(['RATE_UP']),
    );
    setup();

    expect(await screen.findByAltText('작은 개미 캐릭터')).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'Chapter 2 시작하기' }),
    ).toHaveLength(2);
    // Chapter 1 묶음 칩처럼 상황 칩이 나오고, 마친 상황은 ✓로 표시하며 각 상황 주소로 간다.
    const first = await screen.findByRole('link', {
      name: /1\. 금리가 오른 시장/,
    });
    expect(first.getAttribute('href')).toBe('/learning/chapters/2/RATE_UP');
    expect(first.textContent).toContain('✓');
    expect(
      screen
        .getByRole('link', { name: /2\. 경기가 식는 시장/ })
        .getAttribute('href'),
    ).toBe('/learning/chapters/2/SLOWDOWN');
    cleanup();

    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
    setup();
    expect(await screen.findByAltText('일개미 캐릭터')).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'Chapter 3 시작하기' }),
    ).toHaveLength(2);
  });

  it('Chapter 2를 수료했으면 이 브라우저 기록이 없어도 네 상황을 모두 마친 것으로 표시한다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
    setup();

    for (const name of [
      /1\. 금리가 오른 시장/,
      /2\. 경기가 식는 시장/,
      /3\. 물가가 뛰는 시장/,
      /4\. 원화가 약해진 시장/,
    ])
      expect((await screen.findByRole('link', { name })).textContent).toContain(
        '✓',
      );
  });

  it('Chapter 3까지 수료하면 수료 상태와 여왕개미 단계를 보여준다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2, 3]));
    setup();

    expect(await screen.findByAltText('여왕개미 캐릭터')).toBeTruthy();
    expect(screen.getByText('현재 단계 · 여왕개미')).toBeTruthy();
    expect(screen.getByText('학습 전 과정 수료')).toBeTruthy();
    expect(screen.getAllByText('수료')).toHaveLength(3);
    expect(
      screen.getAllByRole('link', { name: '전략 실험실로 이어가기' }),
    ).toHaveLength(1);
    expect(
      screen.queryByRole('link', { name: 'Chapter 3 시작하기' }),
    ).toBeNull();
  });

  it('학습 상태 조회에 실패하면 안내와 함께 다시 시도할 수 있다', async () => {
    vi.mocked(getLearningStatus)
      .mockRejectedValueOnce(new Error('상태 서버 오류'))
      .mockResolvedValueOnce(learningStatusOf([1]));
    setup();

    expect(
      await screen.findByText('학습 상태를 불러오지 못했어요'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByAltText('작은 개미 캐릭터')).toBeTruthy();
  });

  it('콘텐츠 조회 실패를 안내하고 다시 시도한다', async () => {
    vi.mocked(getChapter1Content).mockRejectedValueOnce(
      new Error('콘텐츠 서버 오류'),
    );
    setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: '학습 과정을 불러오지 못했어요',
      }),
    ).toBeTruthy();
    expect(screen.getByText('콘텐츠 서버 오류')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    await screen.findByRole('heading', { level: 1, name: '나의 투자 학습' });
    await waitFor(() => expect(getChapter1Content).toHaveBeenCalledTimes(2));
  });
});
