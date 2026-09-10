export type AssetType = 'ETF' | 'STOCK';
export interface AssetResponse {
  code: string;
  name: string;
}
export interface InvestedAssetRequest {
  code: string;
  amount: number;
}
export interface BacktestRequest {
  totalAmount: number;
  startDate: string;
  endDate: string;
  etf: InvestedAssetRequest[];
  stocks: InvestedAssetRequest[];
  bondAmount: number;
  goldAmount: number;
  cashAmount: number;
}
export interface ArchivePortfolioSummary {
  portfolioId: number;
  title: string;
  startDate: string;
  endDate: string;
  totalAmount: number;
  assetRatios: Array<{ type: AssetGroup; ratio: number }>;
  returnRate: number;
  maxDrawdown: number;
}
export interface ArchiveListResponse {
  portfolios: ArchivePortfolioSummary[];
}
export interface ArchiveLoadResponse {
  portfolioId: number;
  title: string;
  totalAmount: number;
  startDate: string;
  endDate: string;
  assets: Array<
    (
      | { type: AssetType; code: string; name: string }
      | { type: 'BOND' | 'GOLD' | 'CASH' }
    ) & { amount: number }
  >;
}
export type AssetGroup = 'STOCK' | 'BOND' | 'GOLD' | 'CASH';
export interface ExecutionResultResponse {
  portfolioId: number;
  resultId: number;
  portfolio: {
    totalAmount: number;
    startDate: string;
    endDate: string;
    assets: Array<
      (
        | { type: AssetType; code: string; name: string }
        | { type: 'BOND' | 'GOLD' | 'CASH' }
      ) & { amount: number }
    >;
  };
  result: {
    actualStartDate: string;
    actualEndDate: string;
    finalValue: number;
    returnRate: number;
    maxDrawdown: number;
    endAssetRatios: Array<{ type: AssetGroup; ratio: number }>;
  };
  intervals: Array<{
    intervalId: number;
    types: string[];
    startDate: string;
    endDate: string;
    returnRate: number;
    assets: Array<{
      type: AssetGroup;
      ratio: number;
      returnRate: number | null;
      contribution: number;
    }>;
  }>;
}
