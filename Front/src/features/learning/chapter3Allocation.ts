import {
  REHEARSAL_POLICY,
  parseAmount,
} from '@/features/rehearsal/rehearsalForm';
import type { AllocationRow } from '@/features/rehearsal/rehearsalForm';
import type {
  Chapter3BacktestRequest,
  Chapter3ScenarioResponse,
} from './types';

export type FixedAmounts = Record<'bond' | 'gold' | 'cash', string>;

const won = (manwon: number) => manwon * REHEARSAL_POLICY.wonPerManwon;

/**
 * Chapter 3 배분 검증. 기간과 총액은 시나리오가 소유하므로 전략 실험실의 폼 규칙
 * (최소 1년, 지원 기간)을 쓰지 않고 시나리오의 allocationRules만 따른다.
 * 서버가 같은 규칙을 다시 검증하므로 여기서는 화면 안내를 만드는 것이 목적이다.
 */
export function validateChapter3Allocation(
  rows: AllocationRow[],
  amounts: FixedAmounts,
  rules: Chapter3ScenarioResponse['allocationRules'],
) {
  const errors: Record<string, string> = {};
  const unit = `${new Intl.NumberFormat('ko-KR').format(rules.amountUnit / REHEARSAL_POLICY.wonPerManwon)}만원`;
  let total = 0;

  for (const key of ['bond', 'gold', 'cash'] as const) {
    const manwon = parseAmount(amounts[key]);
    if (manwon === null || won(manwon) % rules.amountUnit !== 0)
      errors[`${key}Amount`] = `${unit} 단위로 입력해 주세요.`;
    else total += won(manwon);
  }

  const seen = new Set<string>();
  for (const row of rows) {
    const code = `${row.type}:${row.code}`;
    if (!rules.duplicateCodeAllowed && seen.has(code))
      errors[`${row.id}-code`] = '같은 종목은 한 번만 고를 수 있어요.';
    seen.add(code);
    const manwon = parseAmount(row.amountInput);
    const amount = manwon === null ? null : won(manwon);
    if (amount === null || amount % rules.amountUnit !== 0)
      errors[`${row.id}-amount`] = `${unit} 단위로 입력해 주세요.`;
    else if (amount === 0 && !rules.zeroAmountSecurityIncluded)
      errors[`${row.id}-amount`] = '0만원인 종목은 담을 수 없어요.';
    else if (amount < rules.minimumSecurityAmount)
      errors[`${row.id}-amount`] =
        `종목당 최소 ${new Intl.NumberFormat('ko-KR').format(rules.minimumSecurityAmount / REHEARSAL_POLICY.wonPerManwon)}만원부터 담을 수 있어요.`;
    else total += amount;
  }

  if (
    rules.maximumSecurityCount !== null &&
    rows.length > rules.maximumSecurityCount
  )
    errors.count = `종목은 ${rules.maximumSecurityCount}개까지 고를 수 있어요.`;
  if (Object.keys(errors).length === 0 && total !== rules.requiredTotalAmount)
    errors.sum = '배분 합계가 초기 투자금과 같아야 해요.';

  return { errors, total, valid: Object.keys(errors).length === 0 };
}

/** 금액은 원 단위로 보내고, 0원 종목은 배열에서 뺀다. */
export function toChapter3Request(
  rows: AllocationRow[],
  amounts: FixedAmounts,
): Chapter3BacktestRequest {
  const assets = (type: AllocationRow['type']) =>
    rows
      .filter((row) => row.type === type)
      .map((row) => ({
        code: row.code,
        amount: won(parseAmount(row.amountInput) ?? 0),
      }))
      .filter((asset) => asset.amount > 0);
  const fixed = (key: keyof FixedAmounts) =>
    won(parseAmount(amounts[key]) ?? 0);
  return {
    etf: assets('ETF'),
    stocks: assets('STOCK'),
    bondAmount: fixed('bond'),
    goldAmount: fixed('gold'),
    cashAmount: fixed('cash'),
  };
}

/**
 * 남은 예산을 넘는 입력은 넣을 수 있는 최대값으로 바꾼다.
 * 한도는 초기 투자금에서 다른 자산이 이미 쓴 몫을 뺀 값이다.
 */
export function capAmountInput(next: string, maxManwon: number) {
  const value = parseAmount(next);
  return value !== null && value > maxManwon ? String(maxManwon) : next;
}
