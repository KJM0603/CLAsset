import { describe, expect, it } from 'vitest';

import {
  questionVisuals,
  visualForQuestion,
} from '@/features/diagnosis/questionVisuals';
import { mockTestContent } from '@/mocks/data/test';

describe('questionVisuals', () => {
  it('모든 v4 문항에 이미지와 대체 설명을 제공한다', () => {
    for (const question of mockTestContent.questions) {
      const visual = questionVisuals[question.id];

      expect(visual, question.id).toBeDefined();
      expect(visual?.symbol).toBeTruthy();
      expect(visual?.description).toBeTruthy();
      expect(visual?.image?.asset.src).toBeTruthy();
      expect(visual?.image?.alt).toBeTruthy();
    }
  });

  /*
   * 폭 후보와 sizes 가 빠지면 브라우저가 늘 가장 큰 파일을 고른다. 파일만 작아지고
   * 실제로 받는 바이트는 그대로인 상태라, 변환했다는 사실만으로 통과시키지 않는다.
   */
  it('문항 이미지에 폭 후보와 표시 폭을 함께 제공한다', () => {
    for (const question of mockTestContent.questions) {
      const image = questionVisuals[question.id]?.image;
      if (!image) continue;

      expect(image.asset.srcSet, question.id).toMatch(/\d+w/);
      expect(image.asset.sizes, question.id).toBeTruthy();
      expect(image.asset.sizes, question.id).not.toBe('100vw');
      expect(image.asset.width, question.id).toBeGreaterThan(0);
      expect(image.asset.height, question.id).toBeGreaterThan(0);
    }
  });

  it('새 문항에는 안전한 기본 제작 예정 정보를 제공한다', () => {
    expect(visualForQuestion('TQ-NEXT')).toMatchObject({
      symbol: '💡',
    });
  });
});
