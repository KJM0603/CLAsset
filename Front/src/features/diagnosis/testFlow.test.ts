import { describe, expect, it } from 'vitest';

import { mockTestContent } from '@/mocks/data/test';
import {
  canGoNext,
  currentQuestion,
  initialTestFlowState,
  isCurrentAnswered,
  isLastStep,
  testFlowReducer,
  toAnswers,
  type TestFlowState,
} from '@/features/diagnosis/testFlow';

const questions = mockTestContent.questions;

function answerAll(): Record<string, string> {
  return Object.fromEntries(
    questions.map((question) => [question.id, question.responses[0].id]),
  );
}

function advance(state: TestFlowState) {
  return testFlowReducer(state, { type: 'next', questions });
}

describe('testFlowReducer', () => {
  it('인트로에서 시작하고 선택 없이 첫 문항으로 넘어간다', () => {
    expect(currentQuestion(initialTestFlowState, questions)).toBeNull();
    expect(canGoNext(initialTestFlowState, questions)).toBe(true);
    expect(advance(initialTestFlowState).step).toBe(1);
  });

  it('선택하지 않으면 다음 문항으로 이동할 수 없다', () => {
    const atFirstQuestion = advance(initialTestFlowState);

    expect(canGoNext(atFirstQuestion, questions)).toBe(false);
    expect(advance(atFirstQuestion)).toBe(atFirstQuestion);
  });

  it('선택하면 다음 문항으로 이동할 수 있다', () => {
    const selected = testFlowReducer(advance(initialTestFlowState), {
      type: 'select',
      questionId: 'TQ-01',
      responseId: 'TQ-01-R02',
    });

    expect(canGoNext(selected, questions)).toBe(true);
    expect(advance(selected).step).toBe(2);
  });

  it('이전 문항으로 돌아가도 기존 답변이 유지된다', () => {
    const state = { step: 2, answers: { 'TQ-01': 'TQ-01-R02' } };
    const back = testFlowReducer(state, { type: 'prev' });

    expect(back.step).toBe(1);
    expect(back.answers['TQ-01']).toBe('TQ-01-R02');
    expect(canGoNext(back, questions)).toBe(true);
  });

  it('같은 문항을 다시 선택하면 답변을 덮어쓴다', () => {
    const first = testFlowReducer(initialTestFlowState, {
      type: 'select',
      questionId: 'TQ-01',
      responseId: 'TQ-01-R02',
    });
    const second = testFlowReducer(first, {
      type: 'select',
      questionId: 'TQ-01',
      responseId: 'TQ-01-R04',
    });

    expect(second.answers).toEqual({ 'TQ-01': 'TQ-01-R04' });
  });

  it('인트로 이전으로는 되돌아가지 않는다', () => {
    expect(testFlowReducer(initialTestFlowState, { type: 'prev' })).toBe(
      initialTestFlowState,
    );
  });

  it('콘텐츠가 바뀌면 진행 단계와 답변을 함께 초기화한다', () => {
    const progressed = {
      step: 3,
      answers: { 'TQ-01': 'TQ-01-R02' },
    };

    expect(testFlowReducer(progressed, { type: 'reset' })).toEqual(
      initialTestFlowState,
    );
  });

  it('마지막 문항에서는 더 이상 진행하지 않는다', () => {
    const last = { step: questions.length, answers: answerAll() };

    expect(isLastStep(last, questions)).toBe(true);
    expect(canGoNext(last, questions)).toBe(false);
    expect(advance(last)).toBe(last);
  });

  it('마지막 문항도 선택 전에는 제출 조건을 만족하지 않는다', () => {
    const last = { step: questions.length, answers: {} };

    expect(isCurrentAnswered(last, questions)).toBe(false);
  });

  it('마지막 문항의 제출 여부는 canGoNext로 판단할 수 없다', () => {
    const last = { step: questions.length, answers: answerAll() };

    // canGoNext는 마지막 문항에서 선택과 무관하게 false라 제출 가드로 쓸 수 없다.
    expect(canGoNext(last, questions)).toBe(false);
    expect(isCurrentAnswered(last, questions)).toBe(true);
  });

  it('제출 답변을 문항 순서대로 만든다', () => {
    const answers = toAnswers(
      { step: questions.length, answers: answerAll() },
      questions,
    );

    expect(answers).toHaveLength(questions.length);
    expect(answers.map((answer) => answer.questionId)).toEqual(
      questions.map((question) => question.id),
    );
    expect(answers[0]).toEqual({
      questionId: 'TQ-01',
      responseId: 'TQ-01-R01',
    });
  });

  it('선택하지 않은 문항은 제출 답변에서 제외한다', () => {
    const answers = toAnswers(
      { step: 1, answers: { 'TQ-03': 'TQ-03-R02' } },
      questions,
    );

    expect(answers).toEqual([{ questionId: 'TQ-03', responseId: 'TQ-03-R02' }]);
  });
});
