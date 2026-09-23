export type AssetType = 'ETF' | 'STOCK';
/** 정기 리밸런싱 정책 (계산 정책 v1.3). 없음·분기(3개월)·연(12개월). 서버 enum과 이름이 같다. */
export type RebalancingPolicy = 'NONE' | 'QUARTERLY' | 'ANNUAL';
export interface AssetResponse {
  code: string;
  name: string;
  /**
   * 거르기 칩에 쓰는 분류. type 마다 어휘가 다르다 — 단일종목은 WICS 대분류
   * (에너지·소재·산업재·…), ETF는 네이버 금융 ETF 탭(국내 시장지수·국내 업종·테마·해외 주식)이다.
   * ETF는 바스켓이라 시장지수 상품에 업종이 아예 없어 두 목록을 같은 축으로 묶지 않는다.
   * 서버가 분류를 모르는 종목은 null이며 목록에서 빠지지는 않는다.
   */
  category: string | null;
  /** 단일종목의 WICS 소분류(예: 반도체와반도체장비). ETF는 null. */
  industry: string | null;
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
  rebalancing: RebalancingPolicy;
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
  /** v1.3 이전 저장 응답에는 없을 수 있다. 없으면 리밸런싱 없음으로 읽는다. */
  rebalancing?: RebalancingPolicy | null;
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
    /** 실행 당시 리밸런싱 정책. v1.3 이전 결과에는 없다. */
    rebalancing?: RebalancingPolicy | null;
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
    /** 리밸런싱 실행 횟수. v1.3 이전 결과는 null, 없음 정책은 0. */
    rebalanceCount?: number | null;
    /** 누적 매매금액(원). v1.3 이전 결과는 null. */
    rebalanceTurnover?: number | null;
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
    /** assets의 STOCK을 종목별로 나눈 것. 비교 결과와 종목 분해 이전 결과는 빈 배열이거나 없다. */
    holdings?: HoldingContribution[];
  }>;
  /** 전체 기간 종목별 분해. 주식 미투자와 종목 분해 이전 결과는 빈 배열이거나 없다. */
  holdings?: HoldingContribution[];
}

/**
 * 주식 자산군 안의 한 종목. ratio는 포트폴리오 전체 대비 기간 시작 비중이고,
 * 같은 기간 종목의 ratio·contribution 합은 STOCK 자산군의 값과 같다.
 * 종목 안에는 매매가 없어 returnRate는 가격 수익률이며 null이 아니다.
 */
export interface HoldingContribution {
  type: AssetType;
  code: string;
  name: string;
  ratio: number;
  returnRate: number;
  contribution: number;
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
  /** 리밸런싱이 실행된 거래일(YYYY-MM-DD). 없음 정책이면 빈 배열, v1.3 이전 응답에는 없다. */
  rebalanceDates?: string[];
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
 * v1.2: 사용자 기준선 제약 비교 3종, v1.3: 같은 배분에 리밸런싱만 다른 REBALANCING_TOGGLE.
 * MAX_RETURN·MIN_MDD·MDD_DEFENSE는 v1.1 이전 실행이 저장한 결과에서만 온다.
 */
export type ComparisonType =
  | 'SAME_RISK_MAX_RETURN'
  | 'SAME_RETURN_MIN_RISK'
  | 'NEAREST_BETTER'
  | 'REBALANCING_TOGGLE'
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
    /** 비교 자식의 정책. 격자 3종은 원본과 같고 REBALANCING_TOGGLE은 반대다. */
    rebalancing?: RebalancingPolicy | null;
  };
  result: {
    resultId: number;
    actualStartDate: string;
    actualEndDate: string;
    finalValue: number;
    returnRate: number;
    maxDrawdown: number;
    endAssetRatios: Array<{ type: AssetGroup; ratio: number }>;
    rebalanceCount?: number | null;
    rebalanceTurnover?: number | null;
  };
  intervals: ExecutionResultResponse['intervals'];
}

export interface ResultComparisonResponse {
  portfolioId: number;
  comparisons: ResultComparison[];
}
