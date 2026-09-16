import type { AssetGroup, PortfolioAsset } from './types';

export const assetGroups: Array<{ type: AssetGroup; color: string }> = [
  { type: 'STOCK', color: 'var(--color-asset-stock)' },
  { type: 'BOND', color: 'var(--color-asset-bond)' },
  { type: 'GOLD', color: 'var(--color-asset-gold)' },
  { type: 'CASH', color: 'var(--color-asset-cash)' },
];

/** ETF와 단일종목은 한 화면에서 모두 주식 몫으로 읽는다. */
export function allocationRatios(portfolio: {
  totalAmount: number;
  assets: PortfolioAsset[];
}) {
  return assetGroups.map(({ type }) => ({
    type,
    ratio:
      portfolio.assets
        .filter((asset) =>
          type === 'STOCK'
            ? asset.type === 'ETF' || asset.type === 'STOCK'
            : asset.type === type,
        )
        .reduce((sum, asset) => sum + asset.amount, 0) / portfolio.totalAmount,
  }));
}
