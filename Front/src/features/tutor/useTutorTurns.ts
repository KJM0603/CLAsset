import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import type { InterpretationScope } from '@/features/interpretation/types';
import { postTutorTurn } from './api';
import {
  TUTOR_MESSAGE_MAX_LENGTH,
  TUTOR_PRIOR_LIMIT,
  TUTOR_QUESTION_MAX_LENGTH,
  type TutorPrior,
  type TutorTurnRequest,
  type TutorTurnResponse,
} from './types';

export interface TutorChip {
  label: string;
  /** 성찰 질문(턴 0)의 선택지만 가진다. 없으면 label을 message로 보낸다. */
  choiceId?: string;
}

export interface TutorQuestionView {
  id: string;
  text: string;
  chips: TutorChip[];
}

/** 사용자 답 하나와 그에 대한 튜터 응답. response가 null이면 응답을 기다리는 중이다. */
export interface TutorExchange {
  key: number;
  questionId: string;
  questionText: string;
  answer: string;
  response: TutorTurnResponse | null;
}

export interface TutorError {
  kind: 'disabled' | 'rate-limited' | 'busy' | 'failed';
  message: string;
}

const FREE_QUESTION: TutorQuestionView = {
  id: 'Q.FREE',
  text: '더 궁금한 점이 있으면 물어보세요.',
  chips: [],
};

/**
 * 튜터 오류는 채팅 창 안에서만 알린다. 결과 해석 섹션은 그대로 둔다.
 * 상태 코드가 아니라 오류 코드로 가른다. 결과가 없을 때도 404가 오므로, 튜터가 꺼진 경우만 입력을 잠근다.
 */
export function tutorErrorOf(cause: unknown): TutorError {
  const code = cause instanceof ApiError ? cause.code : null;
  if (code === 'TUTOR_DISABLED') {
    return {
      kind: 'disabled',
      message:
        'AI 챗봇을 지금은 사용할 수 없어요. 위의 결과 해석은 그대로 볼 수 있어요.',
    };
  }
  if (code === 'TUTOR_RATE_LIMITED') {
    return {
      kind: 'rate-limited',
      message: 'AI 챗봇 사용 한도에 닿았어요. 잠시 뒤 다시 시도해 주세요.',
    };
  }
  if (code === 'TUTOR_BUSY') {
    return {
      kind: 'busy',
      message:
        'AI 챗봇이 다른 질문을 처리하고 있어요. 잠시 뒤 다시 시도해 주세요.',
    };
  }
  return {
    kind: 'failed',
    message: '챗봇의 답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  };
}

function clip(text: string, max: number) {
  return text.length > max ? text.slice(0, max) : text;
}

/** 응답을 받은 문답 가운데 마지막 두 개. 서버는 이 값을 믿지 않는 데이터로만 쓴다. */
export function priorOf(exchanges: TutorExchange[]): TutorPrior[] {
  return exchanges
    .filter((exchange) => exchange.response !== null)
    .slice(-TUTOR_PRIOR_LIMIT)
    .map((exchange) => ({
      tutorQuestion: clip(exchange.questionText, TUTOR_QUESTION_MAX_LENGTH),
      userAnswer: clip(exchange.answer, TUTOR_MESSAGE_MAX_LENGTH),
    }));
}

function currentQuestion(
  scope: InterpretationScope,
  exchanges: TutorExchange[],
): TutorQuestionView {
  const answered = [...exchanges]
    .reverse()
    .find((exchange) => exchange.response !== null);
  if (!answered?.response) {
    // 턴 0은 해석 묶음의 성찰 질문이다. 요청 없이 바로 보여준다.
    return {
      id: scope.question.id,
      text: scope.question.text,
      chips: scope.question.choices.map((choice) => ({
        label: choice.label,
        choiceId: choice.id,
      })),
    };
  }
  const next = answered.response.next;
  if (!next) return FREE_QUESTION;
  return {
    id: next.id,
    text: next.text,
    chips: next.chips.map((label) => ({ label })),
  };
}

/**
 * 튜터 대화 상태. 서버는 대화를 저장하지 않으므로 질문 ID와 직전 문답을 화면이 들고 있다가 보낸다.
 * 범위마다 대화 컴포넌트가 하나씩 이 훅을 쓰고, 채팅 창이 그 컴포넌트를 숨긴 채 마운트해 두어 대화를 지킨다.
 */
export function useTutorTurns(portfolioId: number, scope: InterpretationScope) {
  const [exchanges, setExchanges] = useState<TutorExchange[]>([]);
  const [error, setError] = useState<TutorError | null>(null);
  const request = useRef<AbortController | null>(null);
  const nextKey = useRef(0);
  useEffect(() => () => request.current?.abort(), []);

  const pending = exchanges.at(-1)?.response === null;
  const current = currentQuestion(scope, exchanges);

  /** 칩이나 직접 쓴 답을 보낸다. 응답을 받으면 true, 실패하거나 취소되면 false. */
  async function send(chip: TutorChip): Promise<boolean> {
    const answer = chip.label.trim();
    if (pending || answer === '') return false;
    const key = nextKey.current++;
    const searchTopic = [...exchanges]
      .reverse()
      .find((exchange) => exchange.response !== null)?.response?.searchTopic;
    const body: TutorTurnRequest = {
      portfolioId,
      scopeId: scope.scopeId,
      questionId: current.id,
      questionText: clip(current.text, TUTOR_QUESTION_MAX_LENGTH),
      prior: priorOf(exchanges),
      ...(searchTopic
        ? { searchTopic: clip(searchTopic, TUTOR_MESSAGE_MAX_LENGTH) }
        : {}),
      ...(chip.choiceId
        ? { choiceId: chip.choiceId }
        : { message: clip(answer, TUTOR_MESSAGE_MAX_LENGTH) }),
    };
    setExchanges((items) => [
      ...items,
      {
        key,
        questionId: current.id,
        questionText: current.text,
        answer,
        response: null,
      },
    ]);
    setError(null);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await postTutorTurn(body, controller.signal);
      setExchanges((items) =>
        items.map((item) => (item.key === key ? { ...item, response } : item)),
      );
      return true;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        return false;
      }
      setExchanges((items) => items.filter((item) => item.key !== key));
      setError(tutorErrorOf(cause));
      return false;
    }
  }

  return { exchanges, current, pending, error, send };
}
