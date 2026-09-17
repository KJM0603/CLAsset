export type TestQuestionType = 'TENDENCY' | 'KNOWLEDGE';

export interface TestResponse {
  id: string;
  text: string;
  pinnedLast: boolean;
}

export interface TestQuestion {
  id: string;
  type: TestQuestionType;
  scene: string;
  situation: string | null;
  question: string;
  responses: TestResponse[];
}

export interface TestContentResponse {
  contentVersion: string;
  questions: TestQuestion[];
}

export interface TestAnswer {
  questionId: string;
  responseId: string;
}

export interface SubmitTestAnswersRequest {
  contentVersion: string;
  answers: TestAnswer[];
}

export type TendencyType =
  'CONSERVATIVE' | 'MODERATE' | 'GROWTH' | 'AGGRESSIVE';

export interface TendencyResult {
  type: TendencyType;
  name: string;
  description: string;
}

export interface KnowledgeResult {
  correctCount: number;
  totalCount: number;
}

export interface JourneySummary {
  questionId: string;
  text: string;
}

export interface UnfamiliarConcept {
  conceptTag: string;
  chapter: number;
  bundle: number;
  pageId?: string;
}

export interface TestResultResponse {
  contentVersion: string;
  tendency: TendencyResult;
  journeySummaries: JourneySummary[];
  knowledge: KnowledgeResult;
  unfamiliarConcepts: UnfamiliarConcept[];
}
