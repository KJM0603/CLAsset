import { describe, expect, it } from 'vitest';

import {
  questionVisuals,
  visualForQuestion,
} from '@/features/diagnosis/questionVisuals';
import { mockTestContent } from '@/mocks/data/test';

describe('questionVisuals', () => {
  it('모든 v4 문항에 제작 예정 설명을 제공한다', () => {
    for (const question of mockTestContent.questions) {
      const visual = questionVisuals[question.id];

      expect(visual, question.id).toBeDefined();
      expect(visual?.symbol).toBeTruthy();
      expect(visual?.description).toBeTruthy();
    }
  });

  it('새 문항에는 안전한 기본 제작 예정 정보를 제공한다', () => {
    expect(visualForQuestion('TQ-NEXT')).toMatchObject({
      symbol: '💡',
    });
  });
});
