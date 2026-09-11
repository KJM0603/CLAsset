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
}
export interface MatchingElement {
  type: 'MATCHING';
  matchingId: string;
  question: string;
  items: { itemId: string; text: string }[];
  options: LearningOption[];
  answers: { itemId: string; optionId: string }[];
  feedback: string;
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
  chapterId: 1;
  title: string;
  bundles: LearningBundle[];
  completion: { message: string; reviewItems: string[] };
}
