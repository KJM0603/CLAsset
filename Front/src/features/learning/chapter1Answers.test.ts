// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { mockLearningContent } from '@/mocks/data/learning';
import {
  emptyChapter1Answers,
  getAnsweredChapter1BundleIds,
  getChapter1AnswerProgress,
  readChapter1Answers,
  writeChapter1Answers,
} from './chapter1Answers';

afterEach(() => sessionStorage.clear());

describe('Chapter 1 응답 상태', () => {
  it('사용자별 응답을 탭 저장소에서 복원한다', () => {
    const answers = emptyChapter1Answers();
    answers.choices['C1-04-Q01'] = 'C1-04-Q01-O01';
    writeChapter1Answers(7, answers);

    expect(readChapter1Answers(7)).toEqual(answers);
    expect(readChapter1Answers(8)).toEqual(emptyChapter1Answers());
  });

  it('응답한 문제와 묶음 수를 계산한다', () => {
    const answers = emptyChapter1Answers();
    answers.choices['C1-04-Q01'] = 'C1-04-Q01-O01';

    expect(
      getChapter1AnswerProgress(mockLearningContent, answers),
    ).toMatchObject({ completed: 1, total: 7, complete: false });
    expect(getAnsweredChapter1BundleIds(mockLearningContent, answers)).toEqual([
      'C1-B01',
    ]);
  });
});
