import type { LearningAnswers } from './LearningQuestion';
import type { ChapterContentResponse } from './types';
import { flattenPages } from './learningFlow';

const ANSWERS_KEY_PREFIX = 'classet.learning.chapter1-answers';

const answerKey = (userId: number) => `${ANSWERS_KEY_PREFIX}.${userId}`;

export function emptyChapter1Answers(): LearningAnswers {
  return { choices: {}, matching: {} };
}

export function readChapter1Answers(
  userId: number | undefined,
): LearningAnswers {
  if (userId === undefined || typeof window === 'undefined')
    return emptyChapter1Answers();
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(answerKey(userId)) ?? 'null',
    );
    if (typeof value !== 'object' || value === null)
      return emptyChapter1Answers();
    const answers = value as Partial<LearningAnswers>;
    if (
      typeof answers.choices !== 'object' ||
      answers.choices === null ||
      typeof answers.matching !== 'object' ||
      answers.matching === null
    )
      return emptyChapter1Answers();
    return answers as LearningAnswers;
  } catch {
    return emptyChapter1Answers();
  }
}

export function writeChapter1Answers(
  userId: number | undefined,
  answers: LearningAnswers,
) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(answerKey(userId), JSON.stringify(answers));
  } catch {
    // ponytail: 응답 이력 API가 생기면 이 임시 탭 저장을 교체한다.
  }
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
