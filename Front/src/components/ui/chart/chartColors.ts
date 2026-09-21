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

/**
 * ApexCharts는 색을 JS에서 계산하므로 `var(--token)` 문자열을 그대로 받지 못한다.
 * 화면마다 hex를 복사하지 않으려면 토큰을 넘기고 여기서 실제 값으로 바꿔 준다.
 * 스타일이 없는 환경(테스트)에서는 받은 문자열을 그대로 돌려준다.
 */
export function resolveColor(color: string) {
  const token = /^var\((--[^),]+)\)$/.exec(color)?.[1];
  if (!token) return color;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(token)
    .trim();
  return value || color;
}
