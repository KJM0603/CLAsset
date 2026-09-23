import type { CalculationPolicy } from '@/features/rehearsal/CalculationPolicyNotice';
import type { Chapter2Allocation } from './chapter2Draft';
import type { AssetGroup, PortfolioAsset } from '@/features/rehearsal/types';

export interface LearningOption {
  optionId: string;
  text: string;
}
export interface QuizElement {
  type: 'QUIZ';
  questionId: string;
  question: string;
  options: LearningOption[];
  correctOptionId: string;
  correctFeedback: string;
  wrongFeedback: string;
  /** 로그인 사용자가 저장한 선택. 없으면 null이며, 구버전 서버는 필드를 생략한다. */
  selectedOptionId?: string | null;
}
export interface MatchingElement {
  type: 'MATCHING';
  matchingId: string;
  question: string;
  items: { itemId: string; text: string }[];
  options: LearningOption[];
  answers: { itemId: string; optionId: string }[];
  feedback: string;
  /** 로그인 사용자가 저장한 항목별 선택. 일부 항목만 있을 수 있다. */
  selections?: Record<string, string>;
}
export type LearningElement =
  | {
      type: 'QUESTION' | 'TEXT' | 'NOTICE' | 'KEY_MESSAGE';
      title?: string;
      text: string;
    }
  | { type: 'LIST'; title?: string; items: string[] }
  | { type: 'TABLE'; title?: string; headers: string[]; rows: string[][] }
  | QuizElement
  | MatchingElement;
export interface LearningPage {
  pageId: string;
  title: string;
  image?: { src: string; alt: string };
  elements: LearningElement[];
}
export interface LearningBundle {
  bundleId: string;
  title: string;
  subTitle: string;
  pages: LearningPage[];
}
export interface ChapterContentResponse {
  chapterId: number;
  title: string;
  bundles: LearningBundle[];
  completion: { message: string; reviewItems: string[] };
}
/** 미시작 사용자는 bundleId와 pageId가 null이다. 저장 시에는 둘 다 필수다. */
export interface LearningProgress {
  chapterId: number;
  bundleId: string | null;
  pageId: string | null;
}

export interface LearningProgressRequest {
  chapterId: number;
  bundleId: string;
  pageId: string;
}

/** 확인 문제 답안 저장 요청. MATCHING은 현재 선택 전체를 보내며 빈 객체는 삭제다. */
export type LearningResponseRequest =
  | { type: 'QUIZ'; selectedOptionId: string }
  | { type: 'MATCHING'; selections: Record<string, string> };

export type LearningResponseResult = LearningResponseRequest & {
  elementId: string;
  updatedAt: string;
};

export interface ChapterCompletion {
  chapterId: number;
  completed: boolean;
}

/**
 * Chapter 2 실습 — 상황 프리셋과 개념 반응표. 실제 시장 데이터가 아니라 상황에서
 * 일반적으로 기대되는 방향을 교육용 숫자로 옮긴 값이다. 서버는 계산만 하고 저장하지 않는다.
 */
export type Chapter2AssetType = 'STOCK' | 'BOND' | 'GOLD' | 'CASH';

/** "조건 → 가능한 영향 경로" 표의 한 행. */
export interface Chapter2InfluencePath {
  condition: string;
  path: string;
}

/** GET /api/learning/chapters/2/situations 의 한 항목. stage 순서대로 하나씩 클리어한다. */
export interface Chapter2Situation {
  stage: number;
  code: string;
  title: string;
  conditions: string[];
  influencePaths: Chapter2InfluencePath[];
}

export interface Chapter2AllocationRequest {
  situation: string;
  allocation: Chapter2Allocation;
}

export interface Chapter2AssetPerformance {
  type: Chapter2AssetType;
  /** 시작 비중(소수). 비중 0이어도 응답에 들어오며 returnRate는 해설용으로 채워진다. */
  ratio: number;
  returnRate: number;
  contribution: number;
  maxDrawdown: number;
  drawdownContribution: number;
  chainId: number;
  chain: string;
}

export interface Chapter2Contribution {
  type: Chapter2AssetType;
  contribution: number;
  chainId: number;
}

/**
 * 배분 실습의 비교 유형. 코드와 이름은 명세 5.6 Chapter 3 백테스트의 고정 비교 전략과 같다.
 * MINE 만 사용자가 정한 비중이고 나머지 넷은 서버 고정값이다.
 */
export type Chapter2ComparisonType =
  'MINE' | 'CONSERVATIVE' | 'MODERATE' | 'GROWTH' | 'AGGRESSIVE';

/** 서버가 MINE → CONSERVATIVE → MODERATE → GROWTH → AGGRESSIVE 순서로 채운다. */
export interface Chapter2Plan {
  comparisonType: Chapter2ComparisonType;
  /** 유형 이름. 내 배분 · 안정추구형 · 위험중립형 · 적극투자형 · 공격투자형 */
  name: string;
  allocation: Chapter2Allocation;
  endValue: number;
  returnRate: number;
  maxDrawdown: number;
  assets: Chapter2AssetPerformance[];
  /** 양(+)의 기여가 없으면 null이다. */
  topContribution: Chapter2Contribution | null;
  worstContribution: Chapter2Contribution | null;
}

export interface Chapter2PracticeResult {
  situation: Chapter2Situation;
  modelVersion: string;
  calculationPolicy?: CalculationPolicy | null;
  /** 정규화 기준 금액. 항상 100(원)이다. */
  baseValue: number;
  plans: Chapter2Plan[];
}

export interface ChapterStatus {
  chapterId: number;
  completed: boolean;
  /** 해금 여부. 규칙은 서버가 정하고 프론트는 값만 따른다. */
  unlocked: boolean;
}

export interface LearningStatus {
  chapters: ChapterStatus[];
}

/** Chapter 3 시나리오와 사용자가 바꿀 수 없는 투자 조건. 금액은 모두 원 단위다. */
export interface Chapter3ScenarioResponse {
  scenarioId: string;
  title: string;
  decisionDate: string;
  decisionPoint: string;
  decisionPointLabel: string;
  investmentPeriod: { startDate: string; endDate: string };
  totalAmount: number;
  currency: string;
  concepts: string[];
  introduction: string;
  economicIssues: { title: string; description: string }[];
  marketConditions: string[];
  investmentPolicy: {
    investmentMethod: string;
    investmentMethodLabel: string;
    holdingMethod: string;
    holdingMethodLabel: string;
    rebalancing: boolean;
    allowedAssetTypes: string[];
  };
  allocationRules: {
    amountUnit: number;
    minimumSecurityAmount: number;
    /** null이면 선택 개수 제한이 없다. */
    maximumSecurityCount: number | null;
    duplicateCodeAllowed: boolean;
    zeroAmountSecurityIncluded: boolean;
    requiredTotalAmount: number;
  };
}

/** Chapter 3 실행 요청. 기간·총액·운용 조건은 시나리오가 소유해 보내지 않는다. */
export interface Chapter3BacktestRequest {
  etf: { code: string; amount: number }[];
  stocks: { code: string; amount: number }[];
  bondAmount: number;
  goldAmount: number;
  cashAmount: number;
}

export interface Chapter3AssetClassAllocation {
  type: AssetGroup;
  amount: number;
  ratio: number;
}

/** 결과를 저장하지 않는 실행이라 portfolioId·resultId·주요 구간·경제 이슈가 없다. */
export interface Chapter3BacktestResponse {
  tutorToken?: string | null;
  scenario: {
    scenarioId: string;
    title: string;
    decisionDate: string;
    decisionPointLabel: string;
    startDate: string;
    endDate: string;
    totalAmount: number;
    currency: string;
  };
  allocation: {
    assets: PortfolioAsset[];
    assetClassAllocations: Chapter3AssetClassAllocation[];
  };
  result: {
    actualStartDate: string;
    actualEndDate: string;
    finalValue: number;
    returnRate: number;
    maxDrawdown: number;
    endAssetRatios: { type: AssetGroup; ratio: number }[];
    versions: {
      financialDataVersion: string;
      calculationPolicyVersion: string;
      calculationPolicy?: CalculationPolicy | null;
    };
  };
  graph: {
    currency: string;
    actualStartDate: string;
    actualEndDate: string;
    points: { date: string; value: number }[];
  };
  comparisons: {
    comparisonType: 'CONSERVATIVE' | 'MODERATE' | 'GROWTH' | 'AGGRESSIVE';
    name: string;
    assetClassAllocations: Chapter3AssetClassAllocation[];
    result: { finalValue: number; returnRate: number; maxDrawdown: number };
  }[];
}
