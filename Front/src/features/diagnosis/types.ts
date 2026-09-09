export type TestQuestionType = 'TENDENCY' | 'KNOWLEDGE';

export interface TestResponse {
  id: string;
  text: string;
}

export interface TestQuestion {
  id: string;
  type: TestQuestionType;
  situation: string | null;
  question: string;
  responses: TestResponse[];
}

export interface TestContentResponse {
  questions: TestQuestion[];
}

export interface TestAnswer {
  questionId: string;
  responseId: string;
}

export interface SubmitTestAnswersRequest {
  answers: TestAnswer[];
}

export interface TendencyResult {
  type: string;
  name: string;
  subtitle: string;
  description: string;
}

export interface KnowledgeResult {
  level: string;
  text: string;
  description: string | null;
  correctCount: number;
  totalCount: number;
}

export interface UnfamiliarConcept {
  conceptTag: string;
  chapter: number;
  bundle: number;
}

export interface TestResultResponse {
  tendency: TendencyResult;
  knowledge: KnowledgeResult;
  unfamiliarConcepts: UnfamiliarConcept[];
}
