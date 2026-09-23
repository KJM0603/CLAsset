import type { CalculationPolicy } from '@/features/rehearsal/CalculationPolicyNotice';
import type { AssetGroup, IntervalType } from '@/features/rehearsal/types';

/**
 * `GET /api/result/interpretation` 응답. 백엔드 `ResultInterpretationResponse`와 같은 모양이다.
 *
 * 사실 문장의 숫자는 `{{factId}}` 자리표시자이고, 화면이 `value`와 `unit`으로 채운다.
 * 경제 이슈는 담지 않는다. 사건 층은 `/api/result/issues` 응답과 `eventConceptLinks`로 조립한다.
 */
export interface ResultInterpretationResponse {
  portfolioId: number;
  resultId: number;
  ruleVersion: string;
  catalogVersion: string;
  versions: {
    financialDataVersion: string;
    calculationPolicyVersion: string;
    calculationPolicy?: CalculationPolicy | null;
    issueDataVersion: string | null;
  };
  overview: InterpretationScope;
  intervals: InterpretationScope[];
  concepts: Concept[];
  misconceptions: Misconception[];
  /** macroVariable 코드(모든 이슈는 `*`) → 함께 읽을 개념 ID */
  eventConceptLinks: Record<string, string[]>;
  capabilities: { tutorAvailable: boolean };
}

/** 전체 기간(`P`) 또는 한 구간(`I1`~`I3`)의 해석. */
export interface InterpretationScope {
  scopeId: string;
  /** 구간 ID. 전체 기간은 null */
  intervalId: number | null;
  types: IntervalType[];
  startDate: string;
  endDate: string;
  keyFactId: string;
  facts: InterpretationFact[];
  explanations: InterpretationExplanation[];
  misconceptionIds: string[];
  question: InterpretationQuestion;
  limits: string[];
}

export type FactKind =
  | 'PORTFOLIO_RETURN'
  | 'MAX_DRAWDOWN'
  | 'ASSET_START_WEIGHT'
  | 'ASSET_END_WEIGHT'
  | 'ASSET_RETURN'
  | 'ASSET_CONTRIBUTION'
  | 'TOP_POSITIVE'
  | 'TOP_NEGATIVE';

/** RATE는 부호 있는 %, RATE_POINT는 부호 있는 %p, WEIGHT는 부호 없는 %. */
export type FactUnit = 'RATE' | 'RATE_POINT' | 'WEIGHT';

export interface InterpretationFact {
  id: string;
  kind: FactKind;
  asset: AssetGroup | null;
  /** 소수 값. 0.12는 12%, 기여도 0.03은 3%p */
  value: number;
  unit: FactUnit;
  /** 숫자 자리에 `{{id}}`가 들어 있는 문장 */
  text: string;
}

export interface InterpretationExplanation {
  ruleId: string;
  conceptId: string;
  reasonFactIds: string[];
}

/** 채점하지 않는 성찰 질문. */
export interface InterpretationQuestion {
  id: string;
  text: string;
  choices: InterpretationChoice[];
}

export interface InterpretationChoice {
  id: string;
  label: string;
  /** 이 선택지 뒤에 먼저 보여줄 개념 순서 */
  followUpConceptIds: string[];
  /** true면 개념의 쉬운 설명을 먼저 보여준다 */
  easier: boolean;
}

/** 다시 읽을 학습 위치. pageId가 null이면 링크 없이 라벨만 보여준다. */
export interface LearningRef {
  chapterId: number;
  bundleId: string | null;
  pageId: string | null;
  label: string;
}

export interface Concept {
  id: string;
  title: string;
  body: string;
  easierBody: string;
  limit: string;
  learningRef: LearningRef | null;
  misconceptionIds: string[];
}

export interface Misconception {
  id: string;
  claim: string;
  correction: string;
  learningRef: LearningRef | null;
}
