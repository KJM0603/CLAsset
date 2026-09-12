import { describe, expect, it } from 'vitest';
import {
  initialForm,
  formFromArchive,
  isValidDate,
  normalizeAmountInput,
  parseAmount,
  REHEARSAL_POLICY,
  toBacktestRequest,
  validateForm,
} from './rehearsalForm';
const form = {
  ...initialForm,
  startDate: '2020-01-01',
  endDate: '2025-01-01',
  totalAmount: '10',
  cashAmount: '10',
};
describe('리허설 입력 계약', () => {
  it('금액 입력은 숫자만 허용하고 구분 문자는 정리한다', () => {
    expect(normalizeAmountInput('', '10')).toBe('');
    expect(normalizeAmountInput('123', '')).toBe('123');
    expect(normalizeAmountInput('1,000 ', '')).toBe('1000');
    for (const invalid of ['1e3', '-10', '10.5', '만원']) {
      expect(normalizeAmountInput(invalid, '10')).toBe('10');
    }
  });
  it.each(['', '-1', '1.2', '1e4', 'Infinity', '9007199254740992'])(
    '금액 %s 거절',
    (value) => expect(parseAmount(value)).toBeNull(),
  );
  it('윤년과 실제 날짜를 검증한다', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2023-02-29')).toBe(false);
    expect(isValidDate('0000-01-01')).toBe(false);
  });
  it('전액 현금과 빈 종목 목록을 허용한다', () => {
    expect(toBacktestRequest(form)).toMatchObject({
      etf: [],
      stocks: [],
      cashAmount: 100000,
    });
  });
  it('합계, 최소 기간, 지원 기간과 투자금 범위를 검증한다', () => {
    expect(validateForm({ ...form, cashAmount: '1' }).errors.sum).toBeTruthy();
    expect(
      validateForm({ ...form, endDate: '2020-12-30' }).errors.endDate,
    ).toBeTruthy();
    expect(
      validateForm({ ...form, startDate: '2015-02-28' }).errors.startDate,
    ).toBeTruthy();
    expect(
      validateForm({ ...form, endDate: '2026-08-01' }).errors.endDate,
    ).toBeTruthy();
    expect(validateForm({ ...form, totalAmount: '9' }).valid).toBe(false);
    expect(validateForm({ ...form, totalAmount: '100001' }).valid).toBe(false);
  });
  it('양끝 포함 1년과 윤년의 최소 기간을 허용한다', () => {
    expect(
      validateForm({
        ...form,
        startDate: '2020-01-01',
        endDate: '2020-12-31',
      }).errors.endDate,
    ).toBeUndefined();
    expect(
      validateForm({
        ...form,
        startDate: '2020-02-29',
        endDate: '2021-02-28',
      }).errors.endDate,
    ).toBeUndefined();
    expect(REHEARSAL_POLICY).toMatchObject({
      supportStart: '2015-03-01',
      supportEnd: '2026-07-31',
    });
  });
  it('종목 코드와 금액을 보존하고 중복을 거절한다', () => {
    const row = {
      id: 'a',
      type: 'ETF' as const,
      code: '069500',
      name: 'KODEX 200',
      amountInput: '10',
    };
    const invested = { ...form, cashAmount: '0', rows: [row] };
    expect(toBacktestRequest(invested).etf).toEqual([
      { code: '069500', amount: 100000 },
    ]);
    expect(
      validateForm({
        ...invested,
        rows: [row, { ...row, id: 'b', amountInput: '0' }],
      }).errors['b-code'],
    ).toBeTruthy();
  });
  it('보관함의 원 단위 설정을 만원 단위 폼으로 변환한다', () => {
    expect(
      formFromArchive({
        portfolioId: 1,
        title: '보관 전략',
        totalAmount: 10_000_000,
        startDate: '2020-01-01',
        endDate: '2025-01-01',
        assets: [
          {
            type: 'ETF',
            code: '069500',
            name: 'KODEX 200',
            amount: 4_000_000,
          },
          { type: 'CASH', amount: 6_000_000 },
        ],
      }),
    ).toMatchObject({
      totalAmount: '1000',
      cashAmount: '600',
      rows: [{ code: '069500', amountInput: '400' }],
    });
  });
});
