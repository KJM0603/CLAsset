import type { ComparisonType } from './types';

export const comparisonLabels: Record<
  ComparisonType,
  { name: string; note: string }
> = {
  MAX_RETURN: {
    name: '가장 많이 올랐던 배분',
    note: '같은 기간에 누적 수익률이 가장 높았던 배분이에요.',
  },
  MIN_MDD: {
    name: '가장 덜 떨어졌던 배분',
    note: '같은 기간에 최대 낙폭이 가장 작았던 배분이에요.',
  },
  MDD_DEFENSE: {
    name: '내 낙폭 구간을 가장 잘 버틴 배분',
    note: '내 최대 낙폭 구간에서 가장 잘 버틴 배분이에요.',
  },
  SAVED: {
    name: '보관함에 저장한 내 전략',
    note: '같은 기간으로 저장해 둔 내 전략이에요. 시스템이 만든 배분이 아니에요.',
  },
};

export function comparisonName(type: ComparisonType) {
  return comparisonLabels[type].name;
}
