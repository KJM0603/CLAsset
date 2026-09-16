import { assetChartColors } from '@/components/ui/chart/chartColors';

export const chapter2Assets = [
  {
    key: 'stock',
    label: '주식',
    color: assetChartColors.STOCK,
    description:
      '기업 성장과 배당에 참여해요. 큰 가격 변동과 손실 가능성을 함께 감수해요.',
  },
  {
    key: 'bond',
    label: '채권',
    color: assetChartColors.BOND,
    description:
      '이자와 상환을 약속받아요. 금리·신용·물가·유동성 위험이 함께 있어요.',
  },
  {
    key: 'gold',
    label: '금',
    color: assetChartColors.GOLD,
    description:
      '이자와 배당이 없어요. 국제 금가격·환율·수급에 따라 결과가 달라질 수 있어요.',
  },
  {
    key: 'cash',
    label: '현금',
    color: assetChartColors.CASH,
    description:
      '바로 쓸 수 있는 여유가 돼요. 물가가 오르면 구매력이 줄 수 있어요.',
  },
] as const;

export type Chapter2AssetKey = (typeof chapter2Assets)[number]['key'];
export type Chapter2Allocation = Record<Chapter2AssetKey, number>;

export const initialChapter2Allocation: Chapter2Allocation = {
  stock: 40,
  bond: 30,
  gold: 10,
  cash: 20,
};

export interface Chapter2Draft {
  allocation: Chapter2Allocation;
  selectedReasons: string[];
  customReasons: string[];
}

const DRAFT_KEY_PREFIX = 'classet.learning.chapter2-allocation';

function draftKey(userId: number) {
  return `${DRAFT_KEY_PREFIX}.${userId}`;
}

export function isChapter2Allocation(
  value: unknown,
): value is Chapter2Allocation {
  if (typeof value !== 'object' || value === null) return false;
  const allocation = value as Partial<Chapter2Allocation>;
  return chapter2Assets.every((asset) => {
    const percentage = allocation[asset.key];
    return (
      typeof percentage === 'number' &&
      Number.isInteger(percentage) &&
      percentage >= 0 &&
      percentage <= 100
    );
  });
}

export function readChapter2Draft(
  userId: number | undefined,
): Chapter2Draft | null {
  if (userId === undefined || typeof window === 'undefined') return null;
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(draftKey(userId)) ?? 'null',
    );
    if (typeof value !== 'object' || value === null) return null;
    const draft = value as Partial<Chapter2Draft>;
    if (
      !isChapter2Allocation(draft.allocation) ||
      !Array.isArray(draft.selectedReasons) ||
      !draft.selectedReasons.every((reason) => typeof reason === 'string') ||
      !Array.isArray(draft.customReasons) ||
      !draft.customReasons.every((reason) => typeof reason === 'string')
    )
      return null;
    return draft as Chapter2Draft;
  } catch {
    return null;
  }
}

export function writeChapter2Draft(
  userId: number | undefined,
  draft: Chapter2Draft,
) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // ponytail: 서버 저장 API가 생기면 이 임시 탭 저장을 교체한다.
  }
}
