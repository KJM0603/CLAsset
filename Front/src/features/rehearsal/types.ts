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
export type IntervalType = 'MDD' | 'DOWN20' | 'UP20';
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
    versions: {
      financialDataVersion: string;
      calculationPolicyVersion: string;
      issueDataVersion: string | null;
    };
  };
  intervals: Array<{
    intervalId: number;
    types: IntervalType[];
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

export interface ResultGraphResponse {
  portfolioId: number;
  resultId: number;
  currency: 'KRW';
  actualStartDate: string;
  actualEndDate: string;
  points: Array<{
    date: string;
    value: number;
  }>;
}

export interface PossibleImpactPath {
  type: AssetGroup;
  text: string;
}

export interface EconomicIssue {
  issueId: number;
  title: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  eventScope: 'DAILY' | 'MULTI_DAY' | 'STRUCTURAL';
  confirmedFacts: string[];
  macroVariables: string[];
  affectedIndustries: string[];
  relatedAssets: AssetGroup[];
  possibleImpactPaths: PossibleImpactPath[];
  uncertainties: string[];
  verification: {
    extractorVersion: string;
    semanticReviewPassed: boolean;
  };
}

export interface MatchedEconomicIssue extends EconomicIssue {
  rank: number;
  overlapDays: number;
}

export interface ResultIssuesResponse {
  portfolioId: number;
  resultId: number;
  issueDataVersion: string | null;
  dataStatus: 'AVAILABLE' | 'NOT_AVAILABLE';
  matchMode: 'DATE_OVERLAP';
  matchingPolicyVersion: 'DATE_OVERLAP_V1';
  maxIssuesPerInterval: number;
  coverage: {
    startDate: string | null;
    endDate: string | null;
    complete: boolean;
    note: string;
  };
  intervals: Array<{
    intervalId: number;
    types: IntervalType[];
    startDate: string;
    endDate: string;
    coverageStatus: 'COVERED' | 'PARTIAL' | 'OUT_OF_RANGE' | null;
    issues: MatchedEconomicIssue[];
  }>;
}

export interface IssueDetailResponse extends EconomicIssue {
  issueDataVersion: string;
}
