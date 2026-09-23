import type { HoldingContribution } from '@/features/rehearsal/types';

/** 종목이 둘 이상일 때만 나눠 볼 의미가 있다. 하나면 STOCK 행과 같은 값이다. */
export function hasHoldingBreakdown(
  holdings: HoldingContribution[] | undefined,
): holdings is HoldingContribution[] {
  return (holdings?.length ?? 0) >= 2;
}
