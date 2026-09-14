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

function isQuestionPageAnswered(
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
