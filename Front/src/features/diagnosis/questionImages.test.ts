import { describe, expect, it } from 'vitest';

import {
  allQuestionImages,
  introImage,
  questionImages,
} from '@/features/diagnosis/questionImages';
import { mockTestContent } from '@/mocks/data/test';

describe('questionImages', () => {
  it('모든 문항에 이미지와 대체 텍스트를 매핑한다', () => {
    for (const question of mockTestContent.questions) {
      const image = questionImages[question.id];

      expect(image, question.id).toBeDefined();
      expect(image.src).toBeTruthy();
      expect(image.alt).toBeTruthy();
    }
  });

  it('프리로드 목록에 인트로와 전체 문항 이미지를 포함한다', () => {
    expect(allQuestionImages).toContain(introImage);
    expect(allQuestionImages).toHaveLength(
      mockTestContent.questions.length + 1,
    );
  });
});
