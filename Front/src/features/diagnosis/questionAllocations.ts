export interface AllocationSlice {
  name: string;
  /** 총 100만원 기준 금액(만원). 합이 100이라 그대로 퍼센트로 쓴다. */
  amount: number;
  color: string;
}

const assetColors = {
  주식: '#1b64da',
  채권: '#46b6de',
  금: '#f2c66d',
  현금: '#12a15d',
} as const;

const assetNames = Object.keys(assetColors) as (keyof typeof assetColors)[];

function allocation(...amounts: number[]): AllocationSlice[] {
  return assetNames.map((name, index) => ({
    name,
    amount: amounts[index],
    color: assetColors[name],
  }));
}

/**
 * TQ-01은 선택지마다 자산 배분이 다른데 API 응답에는 문구만 있다.
 * 와이어프레임의 배분값을 응답 식별자로 로컬 매핑한다.
 * 매핑이 없는 응답은 문구만 표시한다.
 */
export const allocationsByResponseId: Record<string, AllocationSlice[]> = {
  'TQ-01-R01': allocation(10, 30, 10, 50),
  'TQ-01-R02': allocation(35, 35, 15, 15),
  'TQ-01-R03': allocation(60, 20, 10, 10),
  'TQ-01-R04': allocation(85, 5, 5, 5),
};

/** conic-gradient 색상 정지점. 금액 누적값이 그대로 퍼센트가 된다. */
export function conicGradient(slices: AllocationSlice[]): string {
  let end = 0;
  const stops = slices.map((slice) => {
    end += slice.amount;
    return `${slice.color} 0 ${end}%`;
  });

  return `conic-gradient(${stops.join(', ')})`;
}
