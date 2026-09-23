/** 서버 `TutorTurnRequest.MAX_MESSAGE_LENGTH`와 같다. */
export const TUTOR_MESSAGE_MAX_LENGTH = 500;
/** 서버는 직전 문답을 두 개까지만 받는다. */
export const TUTOR_PRIOR_LIMIT = 2;
/** 서버 `TutorTurnRequest.MAX_QUESTION_LENGTH`와 같다. `questionText`와 `Prior.tutorQuestion`에 쓴다. */
export const TUTOR_QUESTION_MAX_LENGTH = 300;

/**
 * `POST /api/tutor/turns` 요청. 서버는 대화를 저장하지 않으므로 지금 답하는 질문 문장(`questionText`)과
 * 직전 문답(`prior`)은 화면이 보낸다. `choiceId`는 성찰 질문(`Q.EXPECTATION`)에서만 쓰고,
 * 그 밖의 답은 `message`로 보낸다.
 */
export interface TutorTurnRequest {
  portfolioId: number;
  /** `P` 또는 `I1`~`I3` */
  scopeId: string;
  /** 답하는 질문 ID (`Q.EXPECTATION`, `Q.CHECK`, `Q.SUMMARY`, `Q.FREE`) */
  questionId: string;
  /** 화면에 보인 질문 문장. 서버는 `Q.EXPECTATION`에서는 자기 문장을 쓰고, 그 밖에는 믿지 않는 데이터로만 쓴다. */
  questionText: string;
  choiceId?: string;
  message?: string;
  prior: TutorPrior[];
  /** Server-resolved topic, used only as an untrusted retrieval hint. */
  searchTopic?: string;
}

export interface TutorPrior {
  tutorQuestion: string;
  userAnswer: string;
}

/** LLM: 검증을 통과한 AI 답, TEMPLATE_FALLBACK: 준비된 설명, TEMPLATE_REDIRECT: 조언 요청을 학습으로 돌린 답 */
export type TutorSource =
  | 'LLM'
  | 'TEMPLATE_FALLBACK'
  | 'TEMPLATE_REDIRECT'
  | 'TEMPLATE_ABSTAIN'
  | 'REVIEWED_MATERIAL'
  | 'SERVER_POLICY';

export interface TutorKnowledgeReference {
  id: string;
  title: string;
  limit: string;
  citations: {
    id: string;
    title: string;
    authority: string;
    url: string | null;
  }[];
}

/**
 * 튜터 한 턴 응답. 숫자는 문장에 `{{factId}}`로만 들어 있고 사실·사건·개념은 ID로 온다.
 * 화면은 이미 받은 결과 해석 묶음과 경제 이슈 응답으로 숫자·출처·카드를 그린다.
 */
export interface TutorTurnResponse {
  turnId: string;
  searchTopic?: string | null;
  source: TutorSource;
  scopeId: string;
  factIds: string[];
  issueIds: number[];
  explanation: {
    feedback: string | null;
    body: string | null;
    limit: string | null;
    conceptIds: string[];
    misconceptionIds: string[];
  };
  next: TutorNextQuestion | null;
  /** 원인 단정을 막는 안내처럼 서버가 붙인 고정 문장 */
  notice: string | null;
  /** v2의 실제 참조 자료. 이전 응답에서는 없거나 null이다. */
  knowledge?: {
    status: string;
    corpusVersion: string | null;
    retrieverVersion: string | null;
    references: TutorKnowledgeReference[];
  } | null;
}

export interface TutorNextQuestion {
  id: string;
  text: string;
  chips: string[];
}
