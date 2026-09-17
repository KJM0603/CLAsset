import type { TestAnswer, TestQuestion } from '@/features/diagnosis/types';

/** `step` 0은 인트로, 1부터 문항이다. */
export interface TestFlowState {
  step: number;
  answers: Record<string, string>;
}

export type TestFlowAction =
  | { type: 'select'; questionId: string; responseId: string }
  | { type: 'next'; questions: TestQuestion[] }
  | { type: 'prev' }
  | { type: 'reset' };

export const initialTestFlowState: TestFlowState = { step: 0, answers: {} };

export function currentQuestion(
  state: TestFlowState,
  questions: TestQuestion[],
): TestQuestion | null {
  return state.step === 0 ? null : (questions[state.step - 1] ?? null);
}

/** 인트로에는 선택할 것이 없으므로 항상 통과한다. */
export function isCurrentAnswered(
  state: TestFlowState,
  questions: TestQuestion[],
): boolean {
  const question = currentQuestion(state, questions);
  return question === null || question.id in state.answers;
}

export function isLastStep(
  state: TestFlowState,
  questions: TestQuestion[],
): boolean {
  return questions.length > 0 && state.step === questions.length;
}

export function canGoNext(
  state: TestFlowState,
  questions: TestQuestion[],
): boolean {
  return !isLastStep(state, questions) && isCurrentAnswered(state, questions);
}

export function toAnswers(
  state: TestFlowState,
  questions: TestQuestion[],
): TestAnswer[] {
  return questions.flatMap((question) => {
    const responseId = state.answers[question.id];
    return responseId ? [{ questionId: question.id, responseId }] : [];
  });
}

export function testFlowReducer(
  state: TestFlowState,
  action: TestFlowAction,
): TestFlowState {
  switch (action.type) {
    case 'select':
      return {
        ...state,
        answers: { ...state.answers, [action.questionId]: action.responseId },
      };
    case 'next':
      return canGoNext(state, action.questions)
        ? { ...state, step: state.step + 1 }
        : state;
    case 'prev':
      return state.step === 0 ? state : { ...state, step: state.step - 1 };
    case 'reset':
      return initialTestFlowState;
  }
}
