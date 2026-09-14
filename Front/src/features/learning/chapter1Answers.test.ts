import { describe, expect, it } from 'vitest';
import { mockLearningContent } from '@/mocks/data/learning';
import type { ChapterContentResponse } from './types';
import {
  answersFromContent,
  emptyChapter1Answers,
  getAnsweredChapter1BundleIds,
  getChapter1AnswerProgress,
} from './chapter1Answers';

describe('Chapter 1 응답 상태', () => {
  it('콘텐츠 응답의 저장 답안을 화면 상태로 옮기고 없으면 비운다', () => {
    expect(answersFromContent(mockLearningContent)).toEqual(
      emptyChapter1Answers(),
    );
    const content: ChapterContentResponse = JSON.parse(
      JSON.stringify(mockLearningContent),
    );
    const quiz = content.bundles[0].pages[3].elements.find(
      (e) => e.type === 'QUIZ',
    )!;
    const matching = content.bundles[2].pages[4].elements.find(
      (e) => e.type === 'MATCHING',
    )!;
    quiz.selectedOptionId = quiz.options[1].optionId;
    matching.selections = { [matching.items[0].itemId]: 'X' };
    expect(answersFromContent(content)).toEqual({
      choices: { [quiz.questionId]: quiz.options[1].optionId },
      matching: { [matching.matchingId]: { [matching.items[0].itemId]: 'X' } },
    });
  });

  it('응답한 문제와 묶음 수를 계산한다', () => {
    const answers = emptyChapter1Answers();
    answers.choices['C1-04-Q01'] = 'C1-04-Q01-O1';

    expect(
      getChapter1AnswerProgress(mockLearningContent, answers),
    ).toMatchObject({ completed: 1, total: 7, complete: false });
    expect(getAnsweredChapter1BundleIds(mockLearningContent, answers)).toEqual([
      'C1-B01',
    ]);
  });
});
