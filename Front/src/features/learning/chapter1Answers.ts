import type { LearningAnswers } from './LearningQuestion';
import type { ChapterContentResponse } from './types';
import { flattenPages } from './learningFlow';

export function emptyChapter1Answers(): LearningAnswers {
  return { choices: {}, matching: {} };
}

/** 서버가 콘텐츠에 합쳐 준 사용자 답안을 화면 상태로 옮긴다. 답안 필드가 없는 응답은 빈 상태다. */
export function answersFromContent(
  content: ChapterContentResponse,
): LearningAnswers {
  const answers = emptyChapter1Answers();
  for (const { page } of flattenPages(content))
    for (const element of page.elements) {
      if (element.type === 'QUIZ' && element.selectedOptionId)
        answers.choices[element.questionId] = element.selectedOptionId;
      if (element.type === 'MATCHING' && element.selections)
        answers.matching[element.matchingId] = { ...element.selections };
    }
  return answers;
}

/**
 * 확인 문제가 없는 페이지는 null이다. 정답 여부는 보지 않고 응답 여부만 본다.
 * 수료 조건은 여전히 이쪽이다. 페이지 이동 조건은 [isQuestionPageCorrect]가 본다.
 */
export function isQuestionPageAnswered(
  page: ReturnType<typeof flattenPages>[number]['page'],
  answers: LearningAnswers,
) {
  const questions = page.elements.filter(
    (element) => element.type === 'QUIZ' || element.type === 'MATCHING',
  );
  if (questions.length === 0) return null;
  return questions.every((element) =>
    element.type === 'QUIZ'
      ? Boolean(answers.choices[element.questionId])
      : element.items.every((item) =>
          Boolean(answers.matching[element.matchingId]?.[item.itemId]),
        ),
  );
}

/** 확인 문제가 없는 페이지는 null이다. 미응답과 오답을 구분하지 않고 정답만 통과로 본다. */
export function isQuestionPageCorrect(
  page: ReturnType<typeof flattenPages>[number]['page'],
  answers: LearningAnswers,
) {
  const questions = page.elements.filter(
    (element) => element.type === 'QUIZ' || element.type === 'MATCHING',
  );
  if (questions.length === 0) return null;
  return questions.every((element) =>
    element.type === 'QUIZ'
      ? answers.choices[element.questionId] === element.correctOptionId
      : element.answers.every(
          (answer) =>
            answers.matching[element.matchingId]?.[answer.itemId] ===
            answer.optionId,
        ),
  );
}

export function getChapter1AnswerProgress(
  content: ChapterContentResponse,
  answers: LearningAnswers,
) {
  const questions = flattenPages(content)
    .map(({ page }) => {
      const answered = isQuestionPageAnswered(page, answers);
      return answered === null ? null : { pageId: page.pageId, answered };
    })
    .filter((question) => question !== null);
  const completed = questions.filter((question) => question.answered).length;
  return {
    completed,
    total: questions.length,
    firstUnanswered: questions.find((question) => !question.answered)?.pageId,
    complete: completed === questions.length,
  };
}

export function getAnsweredChapter1BundleIds(
  content: ChapterContentResponse,
  answers: LearningAnswers,
) {
  return content.bundles
    .filter((bundle) => {
      const questionStates = bundle.pages
        .map((page) => isQuestionPageAnswered(page, answers))
        .filter((answered) => answered !== null);
      return (
        questionStates.length > 0 &&
        questionStates.every((answered) => answered)
      );
    })
    .map((bundle) => bundle.bundleId);
}
