/** 자산군 색은 tokens.css의 값을 그대로 쓴다. 화면마다 hex를 복사하지 않는다. */
export const assetChartColors = {
  STOCK: 'var(--color-asset-stock)',
  SINGLE_STOCK: 'var(--color-asset-single-stock)',
  BOND: 'var(--color-asset-bond)',
  GOLD: 'var(--color-asset-gold)',
  CASH: 'var(--color-asset-cash)',
} as const;

export type AssetChartColorKey = keyof typeof assetChartColors;

/** 도넛의 채워지지 않은 나머지 구간 색 */
export const chartRestColor = 'var(--color-surface-3)';
