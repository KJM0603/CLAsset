// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  fireEvent,
} from '@testing-library/react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import LearningPage from './LearningPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  getChapter1Content,
  getLearningProgress,
  saveLearningProgress,
  saveLearningResponse,
} from '@/features/learning/api';
import { completeChapter, getLearningStatus } from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { mockLearningContent } from '@/mocks/data/learning';
import { learningStatusOf } from '@/mocks/handlers/learning';

vi.mock('@/features/learning/api');
beforeEach(() => {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 1, nickname: '지은', accessToken: 'token' }),
  );
  vi.mocked(getChapter1Content).mockResolvedValue(mockLearningContent);
  vi.mocked(getLearningProgress).mockResolvedValue({
    chapterId: 1,
    bundleId: null,
    pageId: null,
  });
  vi.mocked(saveLearningProgress).mockResolvedValue(undefined);
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([]));
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 1,
    completed: true,
  });
  vi.mocked(saveLearningResponse).mockResolvedValue({
    elementId: '',
    type: 'QUIZ',
    selectedOptionId: '',
    updatedAt: '',
  });
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
function Location() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="주소">
        {location.pathname}
        {location.search}
      </output>
      <button onClick={() => void navigate(-1)}>브라우저 뒤로</button>
      <button onClick={() => void navigate(1)}>브라우저 앞으로</button>
    </>
  );
}
function setup(url = '/learning', state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[state ? { pathname: url, state } : url]}>
      <AuthProvider>
        <LearningStatusProvider>
          <Location />
          <Routes>
            <Route path="/learning" element={<LearningPage />} />
            <Route
              path="/learning/chapters/1/:pageId?"
              element={<LearningPage />}
            />
          </Routes>
        </LearningStatusProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}
const pages = mockLearningContent.bundles.flatMap((b) => b.pages);

/** 정답을 맞혀야 다음 페이지로 넘어가므로 항상 정답을 고른다. */
function answerQuestionsOn(page: (typeof pages)[number]) {
  for (const element of page.elements) {
    if (element.type === 'QUIZ') {
      document
        .querySelector<HTMLInputElement>(
          `input[name="${element.questionId}"][value="${element.correctOptionId}"]`,
        )
        ?.click();
    }
    if (element.type === 'MATCHING') {
      for (const answer of element.answers)
        fireEvent.change(
          screen.getByLabelText(
            element.items.find((item) => item.itemId === answer.itemId)!.text,
          ),
          { target: { value: answer.optionId } },
        );
    }
  }
}
describe('확인 문제', () => {
  it('"잘 모르겠어요" 보기는 내놓지 않는다', async () => {
    setup('/learning/chapters/1/C1-04');
    const quiz = pages[3].elements.find((e) => e.type === 'QUIZ')!;
    await screen.findByRole('heading', { name: pages[3].title });
    // 목 데이터에 이 보기가 남아 있어야 필터가 실제로 걸린 것이다.
    expect(
      quiz.options.some((option) => option.text.startsWith('잘 모르겠어요')),
    ).toBe(true);

    expect(screen.queryByRole('radio', { name: /잘 모르겠어요/ })).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(quiz.options.length - 1);
  });
  it('오답·정답 피드백과 재선택을 지원하고 페이지를 돌아와도 선택을 보존한다', async () => {
    setup('/learning/chapters/1/C1-04');
    const quiz = pages[3].elements.find((e) => e.type === 'QUIZ')!;
    await screen.findByRole('heading', { name: pages[3].title });
    fireEvent.click(screen.getByRole('radio', { name: quiz.options[0].text }));
    expect(screen.getByText(quiz.wrongFeedback)).toBeTruthy();
    const correct = quiz.options.find(
      (o) => o.optionId === quiz.correctOptionId,
    )!;
    fireEvent.click(screen.getByRole('radio', { name: correct.text }));
    expect(screen.getByText(quiz.correctFeedback)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(
      (screen.getByRole('radio', { name: correct.text }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });
  it('고른 보기 자체에 정답·오답을 표시한다', async () => {
    setup('/learning/chapters/1/C1-04');
    const quiz = pages[3].elements.find((e) => e.type === 'QUIZ')!;
    await screen.findByRole('heading', { name: pages[3].title });
    const choiceOf = (text: string) =>
      screen.getByRole('radio', { name: text }).closest('label')!;
    const correct = quiz.options.find(
      (o) => o.optionId === quiz.correctOptionId,
    )!;
    const wrong = quiz.options.find(
      (o) => o.optionId !== quiz.correctOptionId,
    )!;

    // 고르기 전에는 어느 보기에도 판정이 붙지 않는다.
    expect(choiceOf(correct.text).textContent).not.toContain('정답');

    fireEvent.click(screen.getByRole('radio', { name: wrong.text }));
    expect(choiceOf(wrong.text).textContent).toContain('오답');
    expect(choiceOf(wrong.text).className).toContain('border-error');
    expect(choiceOf(correct.text).textContent).not.toContain('정답');

    fireEvent.click(screen.getByRole('radio', { name: correct.text }));
    expect(choiceOf(correct.text).textContent).toContain('정답');
    expect(choiceOf(correct.text).className).toContain('border-success');
    // 판정은 고른 보기에만 남는다.
    expect(choiceOf(wrong.text).textContent).not.toContain('오답');
  });
  it('오답으로는 다음을 막고 정답을 고르면 푼다', async () => {
    setup('/learning/chapters/1/C1-04');
    const quiz = pages[3].elements.find((e) => e.type === 'QUIZ')!;
    await screen.findByRole('heading', { name: pages[3].title });
    const next = screen.getByRole('button', { name: '다음' });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/확인 문제를 맞히면/)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: quiz.options[0].text }));
    expect((next as HTMLButtonElement).disabled).toBe(true);
    const correct = quiz.options.find(
      (o) => o.optionId === quiz.correctOptionId,
    )!;
    fireEvent.click(screen.getByRole('radio', { name: correct.text }));
    expect((next as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/확인 문제를 맞히면/)).toBeNull();
  });
  it('연결형은 모든 항목을 바르게 연결해야 다음이 풀린다', async () => {
    setup('/learning/chapters/1/C1-14');
    const matching = pages[13].elements.find((e) => e.type === 'MATCHING')!;
    await screen.findByRole('heading', { name: pages[13].title });
    const next = screen.getByRole('button', { name: '다음' });
    for (const item of matching.items)
      fireEvent.change(screen.getByLabelText(item.text), {
        target: { value: matching.options[0].optionId },
      });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    for (const answer of matching.answers)
      fireEvent.change(
        screen.getByLabelText(
          matching.items.find((i) => i.itemId === answer.itemId)!.text,
        ),
        { target: { value: answer.optionId } },
      );
    expect((next as HTMLButtonElement).disabled).toBe(false);
  });
  it('C1-23의 두 문항은 서로 독립적으로 선택한다', async () => {
    setup('/learning/chapters/1/C1-23');
    await screen.findByRole('heading', { name: pages[22].title });
    const quizzes = pages[22].elements.filter((e) => e.type === 'QUIZ');
    for (const quiz of quizzes)
      fireEvent.click(
        screen.getByRole('radio', { name: quiz.options[1].text }),
      );
    expect(
      screen
        .getAllByRole('radio')
        .filter((r) => (r as HTMLInputElement).checked),
    ).toHaveLength(2);
    expect(screen.getAllByText('정답이에요')).toHaveLength(2);
  });
  it('연결형의 오답·정답과 모든 항목 응답 후 피드백을 표시한다', async () => {
    setup('/learning/chapters/1/C1-14');
    await screen.findByRole('heading', { name: pages[13].title });
    const matching = pages[13].elements.find((e) => e.type === 'MATCHING')!;
    // 첫 문항의 답이 아닌 다른 자산을 골라 오답 상태를 만든다.
    const wrong = matching.answers.find(
      (answer) => answer.itemId !== matching.items[0].itemId,
    )!;
    fireEvent.change(screen.getByLabelText(matching.items[0].text), {
      target: { value: wrong.optionId },
    });
    expect(screen.getByText('다시 생각해 볼까요?')).toBeTruthy();
    expect(screen.queryByText(matching.feedback)).toBeNull();
    for (const answer of matching.answers) {
      const item = matching.items.find((i) => i.itemId === answer.itemId)!;
      fireEvent.change(screen.getByLabelText(item.text), {
        target: { value: answer.optionId },
      });
    }
    expect(screen.getByText(matching.feedback)).toBeTruthy();
    expect(screen.getAllByText('정답이에요')).toHaveLength(4);
  });
  it('이미지 로드 실패 시 설명을 남기고 탐색은 가능하다', async () => {
    setup('/learning/chapters/1/C1-01');
    const image = await screen.findByRole('img');
    fireEvent.error(image);
    expect(
      screen.getByText(`이미지를 불러오지 못했어요. ${pages[0].image!.alt}`),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(screen.getByRole('img').getAttribute('alt')).toBe(
      pages[1].image!.alt,
    );
  });
});
describe('확인 문제 저장', () => {
  const quiz = pages[3].elements.find((e) => e.type === 'QUIZ')!;
  const matching = pages[13].elements.find((e) => e.type === 'MATCHING')!;
  it('선택하면 문제 ID와 선택지를 서버에 저장하고, 연결형은 선택 전체를 보낸다', async () => {
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });
    fireEvent.click(screen.getByRole('radio', { name: quiz.options[0].text }));
    expect(saveLearningResponse).toHaveBeenCalledWith(1, quiz.questionId, {
      type: 'QUIZ',
      selectedOptionId: quiz.options[0].optionId,
    });
    // 연결형은 다른 묶음의 페이지라 그 주소로 다시 들어가 확인한다.
    cleanup();
    setup('/learning/chapters/1/C1-14');
    await screen.findByRole('heading', { name: pages[13].title });
    const [first, second] = matching.items;
    fireEvent.change(screen.getByLabelText(first.text), {
      target: { value: matching.options[0].optionId },
    });
    fireEvent.change(screen.getByLabelText(second.text), {
      target: { value: matching.options[1].optionId },
    });
    // 첫 항목 저장이 끝난 뒤 두 항목이 모두 담긴 요청이 이어진다.
    await waitFor(() =>
      expect(saveLearningResponse).toHaveBeenLastCalledWith(
        1,
        matching.matchingId,
        {
          type: 'MATCHING',
          selections: {
            [first.itemId]: matching.options[0].optionId,
            [second.itemId]: matching.options[1].optionId,
          },
        },
      ),
    );
  });
  it('저장 중 빠르게 바꾸면 중간 선택을 버리고 마지막 선택만 보낸다', async () => {
    let finish!: () => void;
    vi.mocked(saveLearningResponse).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            elementId: '',
            type: 'QUIZ',
            selectedOptionId: '',
            updatedAt: '',
          });
      }),
    );
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });
    for (const option of quiz.options.slice(0, 3))
      fireEvent.click(screen.getByRole('radio', { name: option.text }));
    expect(saveLearningResponse).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(saveLearningResponse).toHaveBeenCalledTimes(2));
    expect(saveLearningResponse).toHaveBeenLastCalledWith(1, quiz.questionId, {
      type: 'QUIZ',
      selectedOptionId: quiz.options[2].optionId,
    });
  });
  it('서버가 준 답안으로 선택을 복원하고, 저장에 실패해도 선택을 유지한다', async () => {
    const content: typeof mockLearningContent = JSON.parse(
      JSON.stringify(mockLearningContent),
    );
    const saved = content.bundles[0].pages[3].elements.find(
      (e) => e.type === 'QUIZ',
    )!;
    saved.selectedOptionId = quiz.correctOptionId;
    vi.mocked(getChapter1Content).mockResolvedValue(content);
    vi.mocked(saveLearningResponse).mockRejectedValue(new Error('down'));
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });
    expect(screen.getByText(quiz.correctFeedback)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: quiz.options[0].text }));
    await waitFor(() => expect(saveLearningResponse).toHaveBeenCalled());
    expect(
      (
        screen.getByRole('radio', {
          name: quiz.options[0].text,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByText(quiz.wrongFeedback)).toBeTruthy();
  });
});
describe('Chapter 1 탐색', () => {
  it('모든 확인 문제에 응답하면 31페이지 뒤 수료 팝업과 Chapter 2 진입을 제공한다', async () => {
    setup();
    for (let i = 0; i < pages.length; i++) {
      expect(
        await screen.findByRole('heading', { level: 1, name: pages[i].title }),
      ).toBeTruthy();
      expect(screen.getByLabelText('주소').textContent).toContain(
        pages[i].pageId,
      );
      if (i === 0)
        expect(
          (screen.getByRole('button', { name: '이전' }) as HTMLButtonElement)
            .disabled,
        ).toBe(true);
      answerQuestionsOn(pages[i]);
      fireEvent.click(
        screen.getByRole('button', {
          name: i === 30 ? 'Chapter 1 수료하기' : '다음',
        }),
      );
    }
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /작은 개미로 진화했습니다/ }),
    ).toBeTruthy();
    expect(getChapter1Content).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('link', { name: 'Chapter 2 시작하기' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Chapter 2 시작하기' })
        .getAttribute('href'),
    ).toBe('/learning/chapters/2');
  });
  it('이미 수료한 뒤 수료 주소로 들어오면 팝업 없이 마지막 페이지로 돌려보낸다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup('/learning/chapters/1/complete');

    await screen.findByRole('heading', { name: pages[30].title });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('주소').textContent).toContain('C1-31');
  });

  it('미응답 상태로 수료 주소에 직접 진입하면 첫 확인 문제로 돌려보낸다', async () => {
    setup('/learning/chapters/1/complete');
    await screen.findByRole('heading', { name: pages[3].title });
    expect(screen.getByLabelText('주소').textContent).toContain('C1-04');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('직접 진입과 재마운트에서 URL의 페이지를 유지한다', async () => {
    const view = setup('/learning/chapters/1/C1-12');
    await screen.findByRole('heading', { name: pages[11].title });
    view.unmount();
    setup('/learning/chapters/1/C1-12');
    await screen.findByRole('heading', { name: pages[11].title });
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '12',
    );
  });
  it('잘못된 페이지를 첫 페이지로 교정하고 시나리오 쿼리를 보존한다', async () => {
    setup('/learning/chapters/1/invalid?mockScenario=learning-content-delay');
    await screen.findByRole('heading', { name: pages[0].title });
    expect(screen.getByLabelText('주소').textContent).toBe(
      '/learning/chapters/1/C1-01?mockScenario=learning-content-delay',
    );
    expect(saveLearningProgress).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() =>
      expect(saveLearningProgress).toHaveBeenCalledWith({
        chapterId: 1,
        bundleId: mockLearningContent.bundles[0].bundleId,
        pageId: 'C1-02',
      }),
    );
  });
  it('아직 보지 않은 묶음은 목차에서 누를 수 없다', async () => {
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });

    expect(
      (
        screen.getByRole('button', {
          name: '1. 돈의 가치·물가·금리',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole('button', {
          name: '4. 투자 전에 정할 질문',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
  it('수료했으면 이 브라우저 기록이 없어도 목차의 모든 묶음을 연다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup('/learning/chapters/1/C1-15');
    await screen.findByRole('heading', { name: pages[14].title });

    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: '7. 수익률과 최대 낙폭',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
  });
  it('수료 전에는 답안이 있는 마지막 묶음까지 목차에서 연다', async () => {
    const content: typeof mockLearningContent = JSON.parse(
      JSON.stringify(mockLearningContent),
    );
    // 3번 묶음에만 답해 두어, 답한 개수가 아니라 마지막 위치를 기준으로 여는지 본다.
    for (const bundle of content.bundles.slice(2, 3))
      for (const element of bundle.pages.flatMap((page) => page.elements)) {
        if (element.type === 'QUIZ')
          element.selectedOptionId = element.correctOptionId;
        if (element.type === 'MATCHING')
          element.selections = Object.fromEntries(
            element.answers.map((answer) => [answer.itemId, answer.optionId]),
          );
      }
    vi.mocked(getChapter1Content).mockResolvedValue(content);
    setup('/learning/chapters/1/C1-01');
    await screen.findByRole('heading', { name: pages[0].title });

    const tocButton = (name: string) =>
      screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(tocButton('2. 금리와 채권').disabled).toBe(false);
    expect(tocButton('3. 주식·채권·금·현금').disabled).toBe(false);
    expect(tocButton('4. 투자 전에 정할 질문').disabled).toBe(true);
  });
  it('묶음 이동과 뒤로·앞으로 이동이 화면과 일치한다', async () => {
    // 4번 묶음까지 본 사용자라 목차에서 바로 갈 수 있다.
    localStorage.setItem('classet.learning.chapter1-reached.1', '4');
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });
    // 묶음을 누르면 그 묶음의 첫 페이지(C1-15)로 간다.
    fireEvent.click(
      screen.getByRole('button', { name: '4. 투자 전에 정할 질문' }),
    );
    await screen.findByRole('heading', { name: pages[14].title });
    fireEvent.click(screen.getByText('브라우저 뒤로'));
    await screen.findByRole('heading', { name: pages[3].title });
    fireEvent.click(screen.getByText('브라우저 앞으로'));
    await screen.findByRole('heading', { name: pages[14].title });
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1 }),
    );
  });
  it('오류 후 재시도해도 요청한 위치를 유지한다', async () => {
    vi.mocked(getChapter1Content).mockRejectedValueOnce(new Error('일시 오류'));
    setup('/learning/chapters/1/C1-12');
    expect(
      screen.getByText('Chapter 1 학습 내용을 불러오는 중이에요'),
    ).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await screen.findByRole('heading', { name: pages[11].title });
    await waitFor(() => expect(getChapter1Content).toHaveBeenCalledTimes(2));
  });
  it('비어 있는 콘텐츠를 오류로 처리한다', async () => {
    vi.mocked(getChapter1Content).mockResolvedValue({
      ...mockLearningContent,
      bundles: [],
    });
    setup();
    expect(
      await screen.findByRole('heading', {
        name: '학습 내용을 불러오지 못했어요',
      }),
    ).toBeTruthy();
  });
});
describe('학습 진도', () => {
  it('저장된 위치로 복원하고 없거나 조회에 실패하면 첫 페이지로 간다', async () => {
    vi.mocked(getLearningProgress).mockResolvedValueOnce({
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-12',
    });
    const resumed = setup();
    await screen.findByRole('heading', { name: pages[11].title });
    resumed.unmount();
    vi.mocked(getLearningProgress).mockResolvedValueOnce({
      chapterId: 1,
      bundleId: 'C9-B01',
      pageId: 'C9-01',
    });
    const stale = setup();
    await screen.findByRole('heading', { name: pages[0].title });
    stale.unmount();
    vi.mocked(getLearningProgress).mockRejectedValueOnce(
      new Error('일시 오류'),
    );
    setup();
    await screen.findByRole('heading', { name: pages[0].title });
    expect(getLearningProgress).toHaveBeenCalledTimes(3);
  });
  it('페이지마다 위치를 저장하고 수료 팝업에서는 저장하지 않는다', async () => {
    const view = setup('/learning/chapters/1/C1-31');
    await screen.findByRole('heading', { name: pages[30].title });
    await waitFor(() =>
      expect(saveLearningProgress).toHaveBeenCalledWith({
        chapterId: 1,
        bundleId: mockLearningContent.bundles[6].bundleId,
        pageId: 'C1-31',
      }),
    );
    view.unmount();
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup('/learning/chapters/1/complete', { justCompleted: true });
    await screen.findByRole('dialog');
    expect(saveLearningProgress).toHaveBeenCalledTimes(1);
    expect(getLearningProgress).not.toHaveBeenCalled();
  });
  it('저장 중 빠르게 넘기면 중간 위치를 버리고 최신 위치만 보낸다', async () => {
    const started: string[] = [];
    const release: (() => void)[] = [];
    vi.mocked(saveLearningProgress).mockImplementation((body) => {
      started.push(String(body.pageId));
      return new Promise<void>((resolve) => release.push(resolve));
    });
    setup('/learning/chapters/1/C1-01');
    await screen.findByRole('heading', { name: pages[0].title });
    await waitFor(() => expect(started).toEqual(['C1-01']));

    // 첫 저장이 끝나기 전에 두 페이지를 더 넘긴다.
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByRole('heading', { name: pages[1].title });
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByRole('heading', { name: pages[2].title });
    expect(started).toEqual(['C1-01']);

    release[0]();
    await waitFor(() => expect(started).toEqual(['C1-01', 'C1-03']));
  });
  it('진도를 읽지 못하면 첫 페이지로 열되 서버 위치를 덮어쓰지 않는다', async () => {
    vi.mocked(getLearningProgress).mockRejectedValue(new Error('일시 오류'));
    setup();
    await screen.findByRole('heading', { name: pages[0].title });
    // 떨어진 화면을 저장하면 서버에 남은 실제 진도가 첫 페이지로 지워진다.
    await waitFor(() => expect(getLearningProgress).toHaveBeenCalled());
    expect(saveLearningProgress).not.toHaveBeenCalled();

    // 사용자가 직접 넘긴 위치부터는 다시 저장한다.
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByRole('heading', { name: pages[1].title });
    await waitFor(() =>
      expect(saveLearningProgress).toHaveBeenCalledWith({
        chapterId: 1,
        bundleId: mockLearningContent.bundles[0].bundleId,
        pageId: 'C1-02',
      }),
    );
  });
  it('진도 조회가 늦으면 기다리지 않고 첫 페이지를 연다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(getLearningProgress).mockReturnValue(new Promise(() => {}));
      setup();
      expect(
        screen.getByText('Chapter 1 학습 내용을 불러오는 중이에요'),
      ).toBeTruthy();
      await vi.advanceTimersByTimeAsync(5000);
      expect(
        await screen.findByRole('heading', { name: pages[0].title }),
      ).toBeTruthy();
      expect(saveLearningProgress).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Chapter 1 정리', () => {
  it('정리 화면은 마지막 학습 페이지가 아니라 서버가 준 정리 내용을 보여준다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup('/learning/chapters/1/complete', { justCompleted: true });

    await screen.findByRole('heading', { name: 'Chapter 1 핵심 내용 정리' });
    expect(
      screen.getByText(mockLearningContent.completion.message),
    ).toBeTruthy();
    for (const item of mockLearningContent.completion.reviewItems) {
      expect(screen.getByText(item)).toBeTruthy();
    }
    // 마지막 학습 페이지 제목이 본문으로 다시 나오지 않는다
    expect(screen.queryByRole('heading', { name: pages[30].title })).toBeNull();
  });

  it('수료 팝업의 단원·페이지 수를 학습 콘텐츠에서 계산한다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
    setup('/learning/chapters/1/complete', { justCompleted: true });

    await screen.findByRole('dialog');
    expect(
      screen.getByText(
        `${mockLearningContent.bundles.length} / ${mockLearningContent.bundles.length} 단원 · ${pages.length} 페이지`,
      ),
    ).toBeTruthy();
  });
});
