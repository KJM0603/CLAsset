// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import {
  clearTestResult,
  DIAGNOSIS_RESULT_STORAGE_KEY,
  readTestResult,
  writeTestResult,
} from '@/features/diagnosis/resultSession';
import { mockTestResult } from '@/mocks/data/test';

afterEach(() => window.sessionStorage.clear());

describe('진단 결과 탭 저장소', () => {
  it('정상 결과를 현재 탭에 저장하고 복원한다', () => {
    expect(writeTestResult(mockTestResult)).toBe(true);
    expect(readTestResult()).toEqual(mockTestResult);
  });

  it('손상되었거나 계약에 맞지 않는 결과는 제거한다', () => {
    window.sessionStorage.setItem(
      DIAGNOSIS_RESULT_STORAGE_KEY,
      JSON.stringify({ ...mockTestResult, knowledge: { correctCount: 5 } }),
    );

    expect(readTestResult()).toBeNull();
    expect(
      window.sessionStorage.getItem(DIAGNOSIS_RESULT_STORAGE_KEY),
    ).toBeNull();
  });

  it('JSON으로 해석할 수 없는 결과도 제거한다', () => {
    window.sessionStorage.setItem(DIAGNOSIS_RESULT_STORAGE_KEY, '{broken');

    expect(readTestResult()).toBeNull();
    expect(
      window.sessionStorage.getItem(DIAGNOSIS_RESULT_STORAGE_KEY),
    ).toBeNull();
  });

  it('다시 시작하면 저장 결과를 삭제한다', () => {
    writeTestResult(mockTestResult);
    clearTestResult();
    expect(readTestResult()).toBeNull();
  });
});
