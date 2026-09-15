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
