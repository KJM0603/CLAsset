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
import { getChapter1Content } from '@/features/learning/api';
import { mockLearningContent } from '@/mocks/data/learning';

vi.mock('@/features/learning/api');
beforeEach(() => {
  vi.mocked(getChapter1Content).mockResolvedValue(mockLearningContent);
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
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
function setup(url = '/learning') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Location />
      <Routes>
        <Route path="/learning" element={<LearningPage />} />
        <Route
          path="/learning/chapters/1/:pageId?"
          element={<LearningPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}
const pages = mockLearningContent.bundles.flatMap((b) => b.pages);
describe('확인 문제', () => {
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
  it('연결형의 모름·오답·정답과 모든 항목 응답 후 피드백을 표시한다', async () => {
    setup('/learning/chapters/1/C1-14');
    await screen.findByRole('heading', { name: pages[13].title });
    const matching = pages[13].elements.find((e) => e.type === 'MATCHING')!;
    const unknown = matching.options.find((o) => o.text === '잘 모르겠어요')!;
    fireEvent.change(screen.getByLabelText(matching.items[0].text), {
      target: { value: unknown.optionId },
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
describe('Chapter 1 탐색', () => {
  it('31페이지와 묶음 경계를 조회 한 번으로 탐색한다', async () => {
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
      fireEvent.click(
        screen.getByRole('button', {
          name: i === 30 ? 'Chapter 1 정리 보기' : '다음',
        }),
      );
    }
    expect(
      await screen.findByRole('heading', { name: 'Chapter 1 핵심 내용 정리' }),
    ).toBeTruthy();
    expect(getChapter1Content).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: /Chapter 2/ })).toBeNull();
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
  });
  it('목록 이동과 뒤로·앞으로 이동이 화면과 일치한다', async () => {
    setup('/learning/chapters/1/C1-04');
    await screen.findByRole('heading', { name: pages[3].title });
    fireEvent.change(screen.getByLabelText('학습 페이지 선택'), {
      target: { value: 'C1-14' },
    });
    await screen.findByRole('heading', { name: pages[13].title });
    fireEvent.click(screen.getByText('브라우저 뒤로'));
    await screen.findByRole('heading', { name: pages[3].title });
    fireEvent.click(screen.getByText('브라우저 앞으로'));
    await screen.findByRole('heading', { name: pages[13].title });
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
