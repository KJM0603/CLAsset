import { describe, expect, it } from 'vitest';
import {
  capAmountInput,
  toChapter3Request,
  validateChapter3Allocation,
  type FixedAmounts,
} from './chapter3Allocation';
import { mockChapter3Scenario } from '@/mocks/data/chapter3';
import type { AllocationRow } from '@/features/rehearsal/rehearsalForm';

const rules = mockChapter3Scenario.allocationRules;
const zero: FixedAmounts = { bond: '0', gold: '0', cash: '0' };
const row = (amountInput: string, code = '069500'): AllocationRow => ({
  id: `row-${code}-${amountInput}`,
  type: 'ETF',
  code,
  name: 'KODEX 200',
  amountInput,
});

describe('Chapter 3 배분 검증', () => {
  it('합계가 시나리오 투자금과 같아야 통과한다', () => {
    expect(validateChapter3Allocation([row('1000')], zero, rules).valid).toBe(
      true,
    );
    const short = validateChapter3Allocation([row('999')], zero, rules);
    expect(short.valid).toBe(false);
    expect(short.errors.sum).toBeTruthy();
  });

  it('기간이 1개월이어도 막지 않는다', () => {
    // 전략 실험실의 최소 1년 규칙은 Chapter 3에 적용되지 않는다. 기간을 아예 보지 않는다.
    const result = validateChapter3Allocation(
      [row('600')],
      { bond: '400', gold: '0', cash: '0' },
      rules,
    );
    expect(result.valid).toBe(true);
    expect(result.total).toBe(rules.requiredTotalAmount);
  });

  it('0원 종목과 최소 금액 미만을 막는다', () => {
    const zeroAmount = validateChapter3Allocation(
      [row('0'), row('1000', '102110')],
      zero,
      rules,
    );
    expect(zeroAmount.errors[row('0').id]).toBeUndefined();
    expect(zeroAmount.errors[`${row('0').id}-amount`]).toContain('0만원');
  });

  it('같은 종목을 두 번 담을 수 없다', () => {
    const rows = [
      { ...row('500'), id: 'a' },
      { ...row('500'), id: 'b' },
    ];
    expect(
      validateChapter3Allocation(rows, zero, rules).errors['b-code'],
    ).toBeTruthy();
  });

  it('만원 단위가 아닌 고정 자산 금액을 막는다', () => {
    const result = validateChapter3Allocation(
      [],
      { ...zero, bond: '1.5' },
      rules,
    );
    expect(result.errors.bondAmount).toBeTruthy();
  });
});

describe('Chapter 3 실행 요청 변환', () => {
  it('만원 입력을 원으로 바꾸고 0원 종목은 배열에서 뺀다', () => {
    const request = toChapter3Request(
      [
        row('200'),
        { ...row('0', '102110'), id: 'empty' },
        { ...row('100', '005930'), id: 'stock', type: 'STOCK' },
      ],
      { bond: '400', gold: '100', cash: '200' },
    );

    expect(request).toEqual({
      etf: [{ code: '069500', amount: 2_000_000 }],
      stocks: [{ code: '005930', amount: 1_000_000 }],
      bondAmount: 4_000_000,
      goldAmount: 1_000_000,
      cashAmount: 2_000_000,
    });
    const total =
      request.etf.reduce((sum, a) => sum + a.amount, 0) +
      request.stocks.reduce((sum, a) => sum + a.amount, 0) +
      request.bondAmount +
      request.goldAmount +
      request.cashAmount;
    expect(total).toBe(rules.requiredTotalAmount);
  });
});

describe('예산 초과 입력 보정', () => {
  it('남은 예산을 넘으면 넣을 수 있는 최대값으로 바꾼다', () => {
    expect(capAmountInput('1000', 1000)).toBe('1000');
    expect(capAmountInput('1001', 1000)).toBe('1000');
    expect(capAmountInput('100000', 1000)).toBe('1000');
  });

  it('다른 자산이 이미 쓴 만큼 한도가 줄어든다', () => {
    // 채권 600을 쓴 상태라면 이 칸의 한도는 400이다.
    expect(capAmountInput('400', 400)).toBe('400');
    expect(capAmountInput('900', 400)).toBe('400');
    expect(capAmountInput('50', 0)).toBe('0');
  });

  it('비우는 입력은 건드리지 않는다', () => {
    expect(capAmountInput('', 0)).toBe('');
  });
});
