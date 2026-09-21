import type { ComparisonType } from './types';

export const comparisonLabels: Record<
  ComparisonType,
  { name: string; note: string }
> = {
  SAME_RISK_MAX_RETURN: {
    name: '내 낙폭 이하에서 가장 많이 오른 배분',
    note: '최대 낙폭이 내 것보다 크지 않으면서 누적 수익률이 가장 높았던 배분이에요.',
  },
  SAME_RETURN_MIN_RISK: {
    name: '내 수익률 이상에서 가장 덜 떨어진 배분',
    note: '누적 수익률이 내 것 이상이면서 최대 낙폭이 가장 작았던 배분이에요.',
  },
  NEAREST_BETTER: {
    name: '가장 적게 바꿔서 나보다 나은 배분',
    note: '수익률과 낙폭이 모두 내 것 이상인 배분 중 내 비중에서 가장 조금 움직인 배분이에요.',
  },
  REBALANCING_TOGGLE: {
    name: '같은 배분, 리밸런싱만 다르게',
    note: '내 배분·기간·종목은 그대로 두고 리밸런싱만 바꿨을 때예요.',
  },
  // v1.1 이전 실행이 저장한 비교 결과 표시용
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

/**
 * 서버가 사전에 없는 유형을 보내도 화면이 깨지지 않게 유형명을 그대로 돌려준다.
 * 백엔드가 새 비교 유형을 먼저 배포하면 프론트가 모르는 코드가 내려오는데,
 * 사전을 직접 인덱싱하면 undefined 구조분해로 결과 화면 전체가 ErrorBoundary로 떨어진다.
 */
export function comparisonLabel(type: ComparisonType | string) {
  return (
    comparisonLabels[type as ComparisonType] ?? { name: String(type), note: '' }
  );
}

export function comparisonName(type: ComparisonType | string) {
  return comparisonLabel(type).name;
}
