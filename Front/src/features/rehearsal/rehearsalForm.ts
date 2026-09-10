import type { ArchiveLoadResponse, AssetType, BacktestRequest } from './types';

export interface AllocationRow {
  id: string;
  type: AssetType;
  code: string;
  name: string;
  amountInput: string;
}
export interface RehearsalForm {
  startDate: string;
  endDate: string;
  totalAmount: string;
  bondAmount: string;
  goldAmount: string;
  cashAmount: string;
  rows: AllocationRow[];
}

export const REHEARSAL_POLICY = {
  supportStart: '1995-01-02',
  supportEnd: '2025-12-31',
  minTotalManwon: 10,
  maxTotalManwon: 100_000,
  wonPerManwon: 10_000,
} as const;

export const initialForm: RehearsalForm = {
  startDate: '',
  endDate: '',
  totalAmount: '',
  bondAmount: '0',
  goldAmount: '0',
  cashAmount: '0',
  rows: [],
};

export function formFromArchive(portfolio: ArchiveLoadResponse): RehearsalForm {
  const toManwon = (amount: number) => {
    const value = amount / REHEARSAL_POLICY.wonPerManwon;
    if (!Number.isSafeInteger(value) || value < 0)
      throw new Error('보관함 전략의 금액을 만원 단위로 불러올 수 없습니다.');
    return String(value);
  };
  const fixed = (type: 'BOND' | 'GOLD' | 'CASH') =>
    portfolio.assets.find((asset) => asset.type === type)?.amount ?? 0;
  return {
    startDate: portfolio.startDate,
    endDate: portfolio.endDate,
    totalAmount: toManwon(portfolio.totalAmount),
    bondAmount: toManwon(fixed('BOND')),
    goldAmount: toManwon(fixed('GOLD')),
    cashAmount: toManwon(fixed('CASH')),
    rows: portfolio.assets.flatMap((asset, index) =>
      asset.type === 'ETF' || asset.type === 'STOCK'
        ? [
            {
              id: `archive-${index}`,
              type: asset.type,
              code: asset.code,
              name: asset.name,
              amountInput: toManwon(asset.amount),
            },
          ]
        : [],
    ),
  };
}

export function parseAmount(input: string): number | null {
  if (!/^\d+$/.test(input)) return null;
  const value = Number(input);
  return Number.isSafeInteger(value) ? value : null;
}

export function normalizeAmountInput(next: string, previous = '') {
  if (/^\d*$/.test(next)) return next;
  if (/^[\d,\s]*$/.test(next)) return next.replace(/[,\s]/g, '');
  return previous;
}

export function isValidDate(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || input.startsWith('0000'))
    return false;
  const date = new Date(`${input}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === input
  );
}

function minimumEndDate(startDate: string) {
  const [year, month, day] = startDate.split('-').map(Number);
  const anniversary = new Date(Date.UTC(year + 1, month - 1, day));
  anniversary.setUTCDate(anniversary.getUTCDate() - 1);
  return anniversary.toISOString().slice(0, 10);
}

export function validateForm(form: RehearsalForm) {
  const errors: Record<string, string> = {};
  if (!isValidDate(form.startDate))
    errors.startDate = '시작일을 입력해 주세요.';
  if (!isValidDate(form.endDate)) errors.endDate = '종료일을 입력해 주세요.';
  if (
    !errors.startDate &&
    (form.startDate < REHEARSAL_POLICY.supportStart ||
      form.startDate > REHEARSAL_POLICY.supportEnd)
  )
    errors.startDate = '지원 기간 안에서 시작일을 선택해 주세요.';
  if (
    !errors.endDate &&
    (form.endDate < REHEARSAL_POLICY.supportStart ||
      form.endDate > REHEARSAL_POLICY.supportEnd)
  )
    errors.endDate = '지원 기간 안에서 종료일을 선택해 주세요.';
  if (
    !errors.startDate &&
    !errors.endDate &&
    form.endDate < minimumEndDate(form.startDate)
  )
    errors.endDate = '분석 기간은 최소 1년 이상이어야 합니다.';
  const total = parseAmount(form.totalAmount);
  if (
    total === null ||
    total < REHEARSAL_POLICY.minTotalManwon ||
    total > REHEARSAL_POLICY.maxTotalManwon
  )
    errors.totalAmount =
      '초기 투자금은 10만원부터 100,000만원까지 입력해 주세요.';
  let sum = 0;
  for (const key of ['bondAmount', 'goldAmount', 'cashAmount'] as const) {
    const amount = parseAmount(form[key]);
    if (amount === null)
      errors[key] = '0 이상의 만원 단위 정수를 입력해 주세요.';
    else sum += amount;
  }
  const seen = new Set<string>();
  for (const row of form.rows) {
    const key = `${row.type}:${row.code}`;
    if (!row.code || seen.has(key))
      errors[`${row.id}-code`] = '중복되지 않는 종목을 선택해 주세요.';
    seen.add(key);
    const amount = parseAmount(row.amountInput);
    if (amount === null)
      errors[`${row.id}-amount`] = '0 이상의 만원 단위 정수를 입력해 주세요.';
    else sum += amount;
  }
  if (!Number.isSafeInteger(sum))
    errors.sum = '배분 합계가 입력 가능한 범위를 초과했습니다.';
  else if (total !== null && sum !== total)
    errors.sum = '배분 합계가 총 투자금과 같아야 합니다.';
  return { errors, sum, total, valid: Object.keys(errors).length === 0 };
}

export function toBacktestRequest(form: RehearsalForm): BacktestRequest {
  if (!validateForm(form).valid) throw new Error('입력값을 확인해 주세요.');
  return {
    startDate: form.startDate,
    endDate: form.endDate,
    totalAmount: Number(form.totalAmount) * REHEARSAL_POLICY.wonPerManwon,
    bondAmount: Number(form.bondAmount) * REHEARSAL_POLICY.wonPerManwon,
    goldAmount: Number(form.goldAmount) * REHEARSAL_POLICY.wonPerManwon,
    cashAmount: Number(form.cashAmount) * REHEARSAL_POLICY.wonPerManwon,
    etf: form.rows
      .filter((row) => row.type === 'ETF')
      .map((row) => ({
        code: row.code,
        amount: Number(row.amountInput) * REHEARSAL_POLICY.wonPerManwon,
      })),
    stocks: form.rows
      .filter((row) => row.type === 'STOCK')
      .map((row) => ({
        code: row.code,
        amount: Number(row.amountInput) * REHEARSAL_POLICY.wonPerManwon,
      })),
  };
}
