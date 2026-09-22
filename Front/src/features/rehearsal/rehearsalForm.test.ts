import { describe, expect, it } from 'vitest';
import {
  initialForm,
  formFromArchive,
  isValidDate,
  normalizeAmountInput,
  parseAmount,
  REHEARSAL_POLICY,
  rebalancingLabel,
  toBacktestRequest,
  validateForm,
} from './rehearsalForm';
/** 현금 10만원짜리 최소 구성. 자산 금액의 합계가 곧 초기 투자금이다. */
const form = {
  ...initialForm,
  startDate: '2020-01-01',
  endDate: '2025-01-01',
  cashAmount: '10',
};
describe('전략 실험실 입력 계약', () => {
  it('금액 입력은 숫자만 허용하고 구분 문자는 정리한다', () => {
    expect(normalizeAmountInput('', '10')).toBe('');
    expect(normalizeAmountInput('123', '')).toBe('123');
    expect(normalizeAmountInput('1,000 ', '')).toBe('1000');
    // '0' 뒤에 이어 써도 앞자리 0이 남지 않는다. 0 하나만 있으면 그대로 둔다.
    expect(normalizeAmountInput('0100', '0')).toBe('100');
    expect(normalizeAmountInput('010', '0')).toBe('10');
    expect(normalizeAmountInput('00', '0')).toBe('0');
    expect(normalizeAmountInput('0', '')).toBe('0');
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
  it('리밸런싱은 기본 없음이고 선택값을 요청에 그대로 담는다', () => {
    expect(toBacktestRequest(form).rebalancing).toBe('NONE');
    expect(
      toBacktestRequest({ ...form, rebalancing: 'QUARTERLY' }).rebalancing,
    ).toBe('QUARTERLY');
    expect(rebalancingLabel('ANNUAL')).toBe('연');
    // 서버가 모르는 값을 주거나(v1.3 이전 응답) 비어 있으면 없음으로 읽는다.
    expect(rebalancingLabel(undefined)).toBe('없음');
    expect(rebalancingLabel('WEEKLY')).toBe('없음');
  });
  it('최소 기간, 지원 기간과 투자금 범위를 검증한다', () => {
    expect(
      validateForm({ ...form, endDate: '2020-12-30' }).errors.endDate,
    ).toBeTruthy();
    expect(
      validateForm({ ...form, startDate: '2015-02-28' }).errors.startDate,
    ).toBeTruthy();
    expect(
      validateForm({ ...form, endDate: '2026-08-01' }).errors.endDate,
    ).toBeTruthy();
    // 총액은 자산 금액의 합계다. 범위를 벗어나면 실행할 수 없다.
    expect(
      validateForm({ ...form, cashAmount: '9' }).errors.total,
    ).toBeTruthy();
    expect(
      validateForm({ ...form, cashAmount: '100001' }).errors.total,
    ).toBeTruthy();
    expect(validateForm({ ...form, cashAmount: '100000' }).valid).toBe(true);
  });

  it('고정 투자금을 받으면 합계가 그 값과 같아야 한다', () => {
    // Chapter 3처럼 시나리오가 투자금을 정한 화면의 규칙이다.
    const fixed = { ...form, fixedTotal: 1000 };
    expect(validateForm(fixed).errors.sum).toBeTruthy();
    expect(validateForm(fixed).total).toBe(1000);
    expect(validateForm({ ...fixed, cashAmount: '1000' }).valid).toBe(true);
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
      cashAmount: '600',
      rows: [{ code: '069500', amountInput: '400' }],
    });
  });

  it('보관함의 리밸런싱 정책을 복원하고 없으면 없음으로 둔다', () => {
    const assets = [
      {
        type: 'ETF' as const,
        code: '069500',
        name: 'KODEX 200',
        amount: 4_000_000,
      },
      { type: 'CASH' as const, amount: 6_000_000 },
    ];
    expect(
      formFromArchive({
        startDate: '2020-01-01',
        endDate: '2025-01-01',
        assets,
        rebalancing: 'ANNUAL',
      }).rebalancing,
    ).toBe('ANNUAL');
    expect(
      formFromArchive({
        startDate: '2020-01-01',
        endDate: '2025-01-01',
        assets,
      }).rebalancing,
    ).toBe('NONE');
    expect(
      formFromArchive({
        startDate: '2020-01-01',
        endDate: '2025-01-01',
        assets,
        rebalancing: null,
      }).rebalancing,
    ).toBe('NONE');
  });

  it('보관함을 불러오면 자산 합계가 그대로 초기 투자금이 된다', () => {
    const loaded = formFromArchive({
      startDate: '2020-01-01',
      endDate: '2025-01-01',
      assets: [
        { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 4_000_000 },
        { type: 'CASH', amount: 6_000_000 },
      ],
    });
    expect(loaded.fixedTotal).toBeUndefined();
    expect(validateForm(loaded).total).toBe(1000);
    expect(toBacktestRequest(loaded).totalAmount).toBe(10_000_000);
  });
});
