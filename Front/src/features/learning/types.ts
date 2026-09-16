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
