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
/** 보관함 제외는 soft delete라 Portfolio는 남고 노출 상태만 false가 된다. */
export interface ArchiveDeleteResponse {
  portfolioId: number;
  isSaved: boolean;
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
  /** 계약상 현재는 KRW뿐이지만 서버는 문자열로 준다. */
  currency: string;
  actualStartDate: string;
  actualEndDate: string;
  points: Array<{
    date: string;
    value: number;
  }>;
}

export interface PossibleImpactPath {
  type: string;
  text: string;
}

export interface IssueSourceLink {
  publisher: string;
  title: string;
  url: string;
  publishedAt: string;
  sourceType: 'OFFICIAL' | 'PRESS' | 'RESEARCH';
}

export interface FactSourceLink {
  /** `confirmedFacts`의 0부터 시작하는 인덱스 */
  factIndex: number;
  sources: IssueSourceLink[];
}

export interface EconomicIssue {
  issueId: number;
  title: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  eventScope: string;
  confirmedFacts: string[];
  factSourceLinks: FactSourceLink[];
  macroVariables: string[];
  affectedIndustries: string[];
  relatedAssets: string[];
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
  matchingPolicyVersion: string;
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

export interface SavePortfolioRequest {
  portfolioId: number;
  title: string;
}

export interface SavePortfolioResponse {
  portfolioId: number;
  title: string;
  isSaved: boolean;
  savedAt: string;
}

export type PortfolioAsset = (
  | { type: AssetType; code: string; name: string }
  | { type: 'BOND' | 'GOLD' | 'CASH' }
) & { amount: number };

/**
 * 시스템이 만든 비교 전략의 종류. SAVED는 사용자의 저장 전략이다.
 * 계산 정책 v1.2는 사용자 기준선 제약 비교 3종만 만든다.
 * MAX_RETURN·MIN_MDD·MDD_DEFENSE는 v1.1 이전 실행이 저장한 결과에서만 온다.
 */
export type ComparisonType =
  | 'SAME_RISK_MAX_RETURN'
  | 'SAME_RETURN_MIN_RISK'
  | 'NEAREST_BETTER'
  | 'MAX_RETURN'
  | 'MIN_MDD'
  | 'MDD_DEFENSE'
  | 'SAVED';

export interface ResultComparison {
  comparisonType: ComparisonType;
  portfolio: {
    portfolioId: number;
    totalAmount: number;
    startDate: string;
    endDate: string;
    assets: PortfolioAsset[];
  };
  result: {
    resultId: number;
    actualStartDate: string;
    actualEndDate: string;
    finalValue: number;
    returnRate: number;
    maxDrawdown: number;
    endAssetRatios: Array<{ type: AssetGroup; ratio: number }>;
  };
  intervals: ExecutionResultResponse['intervals'];
}

export interface ResultComparisonResponse {
  portfolioId: number;
  comparisons: ResultComparison[];
}
