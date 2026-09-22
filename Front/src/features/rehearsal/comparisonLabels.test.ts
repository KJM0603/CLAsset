import { describe, expect, it } from 'vitest';
import { comparisonLabel, comparisonName } from './comparisonLabels';

describe('comparisonLabel', () => {
  it('계산 정책 v1.2의 비교 유형에 이름을 준다', () => {
    expect(comparisonName('SAME_RISK_MAX_RETURN')).toBe(
      '내 낙폭 이하에서 가장 많이 오른 배분',
    );
    expect(comparisonName('SAME_RETURN_MIN_RISK')).toBe(
      '내 수익률 이상에서 가장 덜 떨어진 배분',
    );
    expect(comparisonName('NEAREST_BETTER')).toBe(
      '가장 적게 바꿔서 나보다 나은 배분',
    );
  });

  it('v1.1 이전 실행이 저장한 유형도 계속 읽는다', () => {
    expect(comparisonName('MAX_RETURN')).toBe('가장 많이 올랐던 배분');
    expect(comparisonName('SAVED')).toBe('보관함에 저장한 내 전략');
  });

  // 백엔드가 새 유형을 먼저 배포하면 프론트가 모르는 코드가 내려온다.
  // 사전을 직접 인덱싱하던 때는 undefined 구조분해로 결과 화면이 통째로 죽었다.
  it('사전에 없는 유형이 와도 던지지 않고 코드를 그대로 보여준다', () => {
    expect(() => comparisonLabel('NEW_TYPE_FROM_SERVER')).not.toThrow();
    expect(comparisonLabel('NEW_TYPE_FROM_SERVER')).toEqual({
      name: 'NEW_TYPE_FROM_SERVER',
      note: '',
    });
    expect(comparisonName('NEW_TYPE_FROM_SERVER')).toBe('NEW_TYPE_FROM_SERVER');
  });
});
