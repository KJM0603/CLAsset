import { describe, expect, it } from 'vitest';
import { addCalendarYears } from './rehearsalDate';

describe('전략 실험실 빠른 분석 기간', () => {
  it('같은 월일을 유지해 연도를 더한다', () => {
    expect(addCalendarYears('2020-01-02', 5)).toBe('2025-01-02');
  });

  it('윤년 2월 29일은 대상 연도의 마지막 날로 보정한다', () => {
    expect(addCalendarYears('2020-02-29', 1)).toBe('2021-02-28');
    expect(addCalendarYears('2020-02-29', 4)).toBe('2024-02-29');
  });

  it('유효하지 않은 시작일은 계산하지 않는다', () => {
    expect(addCalendarYears('', 1)).toBeNull();
    expect(addCalendarYears('2023-02-29', 1)).toBeNull();
  });
});
