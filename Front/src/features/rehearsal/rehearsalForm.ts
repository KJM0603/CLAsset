import type {
  ArchiveLoadResponse,
  AssetType,
  BacktestRequest,
  RebalancingPolicy,
} from './types';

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
  bondAmount: string;
  goldAmount: string;
  cashAmount: string;
  rows: AllocationRow[];
  /** 정기 리밸런싱 정책. 기본은 없음(매수 후 보유). */
  rebalancing: RebalancingPolicy;
  /**
   * 시나리오가 정한 고정 투자금(만원). Chapter 3처럼 총액이 미리 정해진 화면만 넘긴다.
   * 없으면 자산별 금액의 합계가 곧 초기 투자금이다.
   */
  fixedTotal?: number;
}

/**
 * 리밸런싱 선택지. 화면의 칩·요약·결과 표기가 모두 이 목록의 라벨과 설명을 쓴다.
 * 규칙(계산 정책 v1.3): 시작일 기준 경과 개월마다 네 자산군 비중을 처음 비중으로 되돌린다. 수수료 없음.
 */
export const REBALANCING_OPTIONS: ReadonlyArray<{
  value: RebalancingPolicy;
  label: string;
  description: string;
}> = [
  {
    value: 'NONE',
    label: '없음',
    description: '매수 후 보유. 처음 산 그대로 끝까지 들고 가요.',
  },
  {
    value: 'QUARTERLY',
    label: '분기',
    description:
      '3개월마다 오른 자산을 팔고 떨어진 자산을 사서 처음 비중으로 되돌려요. 수수료 없이 계산해요.',
  },
  {
    value: 'ANNUAL',
    label: '연',
    description:
      '12개월마다 오른 자산을 팔고 떨어진 자산을 사서 처음 비중으로 되돌려요. 수수료 없이 계산해요.',
  },
];

/** 서버가 준 값이 목록에 있으면 그대로, 없거나 비어 있으면 없음으로 읽는다(v1.3 이전 응답 호환). */
export function normalizeRebalancing(
  value: string | null | undefined,
): RebalancingPolicy {
  return REBALANCING_OPTIONS.some((option) => option.value === value)
    ? (value as RebalancingPolicy)
    : 'NONE';
}

export function rebalancingLabel(value: string | null | undefined) {
  const policy = normalizeRebalancing(value);
  return REBALANCING_OPTIONS.find((option) => option.value === policy)!.label;
}

export function rebalancingDescription(value: string | null | undefined) {
  const policy = normalizeRebalancing(value);
  return REBALANCING_OPTIONS.find((option) => option.value === policy)!
    .description;
}

export const REHEARSAL_POLICY = {
  supportStart: '2015-03-01',
  supportEnd: '2026-07-31',
  minTotalManwon: 10,
  maxTotalManwon: 100_000,
  wonPerManwon: 10_000,
} as const;

export const initialForm: RehearsalForm = {
  startDate: '',
  endDate: '',
  bondAmount: '0',
  goldAmount: '0',
  cashAmount: '0',
  rows: [],
  rebalancing: 'NONE',
};

/** 보관함 응답과 실행 결과의 설정은 필요한 필드가 같아 둘 다 받는다. */
export function formFromArchive(
  portfolio: Pick<ArchiveLoadResponse, 'startDate' | 'endDate' | 'assets'> & {
    rebalancing?: RebalancingPolicy | null;
  },
): RehearsalForm {
  const toManwon = (amount: number) => {
    const value = amount / REHEARSAL_POLICY.wonPerManwon;
    if (!Number.isSafeInteger(value) || value < 0)
      throw new Error('보관함 전략의 금액을 만원 단위로 불러올 수 없습니다.');
    return String(value);
  };
  const fixed = (type: 'BOND' | 'GOLD' | 'CASH') =>
    portfolio.assets.find((asset) => asset.type === type)?.amount ?? 0;
  // 총액은 따로 읽지 않는다. 불러온 자산 금액의 합계가 곧 초기 투자금이다.
  return {
    startDate: portfolio.startDate,
    endDate: portfolio.endDate,
    bondAmount: toManwon(fixed('BOND')),
    goldAmount: toManwon(fixed('GOLD')),
    cashAmount: toManwon(fixed('CASH')),
    rebalancing: normalizeRebalancing(portfolio.rebalancing),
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

/**
 * 금액 칸에 들어온 문자열을 숫자만 남긴 형태로 다듬는다.
 * 앞자리 0은 지운다. 칸이 '0'으로 시작하는데 그 뒤에 이어 쓰면 '0100'이 되기 때문이다.
 */
export function normalizeAmountInput(next: string, previous = '') {
  if (/^\d*$/.test(next)) return stripLeadingZeros(next);
  if (/^[\d,\s]*$/.test(next))
    return stripLeadingZeros(next.replace(/[,\s]/g, ''));
  return previous;
}

function stripLeadingZeros(digits: string) {
  return digits.replace(/^0+(?=\d)/, '');
}

export function isValidDate(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || input.startsWith('0000'))
    return false;
  const date = new Date(`${input}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === input
  );
}

/** 최소 분석 기간 1년을 채우는 가장 이른 종료일. */
export function minimumEndDate(startDate: string) {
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
  // 고정 투자금을 받지 않았으면 합계가 곧 초기 투자금이라 불일치가 생길 수 없다.
  const total = form.fixedTotal ?? sum;
  if (!Number.isSafeInteger(sum))
    errors.sum = '배분 합계가 입력 가능한 범위를 초과했습니다.';
  else if (form.fixedTotal !== undefined && sum !== form.fixedTotal)
    errors.sum = '배분 합계가 총 투자금과 같아야 합니다.';
  if (
    total < REHEARSAL_POLICY.minTotalManwon ||
    total > REHEARSAL_POLICY.maxTotalManwon
  )
    errors.total = '자산별 금액의 합계가 10만원부터 100,000만원 사이여야 해요.';
  return { errors, sum, total, valid: Object.keys(errors).length === 0 };
}

export function toBacktestRequest(form: RehearsalForm): BacktestRequest {
  const { valid, total } = validateForm(form);
  if (!valid) throw new Error('입력값을 확인해 주세요.');
  return {
    startDate: form.startDate,
    endDate: form.endDate,
    totalAmount: total * REHEARSAL_POLICY.wonPerManwon,
    bondAmount: Number(form.bondAmount) * REHEARSAL_POLICY.wonPerManwon,
    goldAmount: Number(form.goldAmount) * REHEARSAL_POLICY.wonPerManwon,
    cashAmount: Number(form.cashAmount) * REHEARSAL_POLICY.wonPerManwon,
    rebalancing: form.rebalancing,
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
