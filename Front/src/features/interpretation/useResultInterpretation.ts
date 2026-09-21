import { useCallback, useEffect, useState } from 'react';
import { getResultInterpretation } from './api';
import type { ResultInterpretationResponse } from './types';

export type ResultInterpretationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'success'; data: ResultInterpretationResponse };

type Settled =
  | { key: string; outcome: 'success'; data: ResultInterpretationResponse }
  | { key: string; outcome: 'error'; error: string };

/**
 * 결과 해석을 open이 처음 true가 될 때 한 번만 조회한다. 결과 화면은 실행 결과를 받은 뒤에 열고,
 * 받은 상태를 해석 섹션과 떠 있는 AI 튜터에 같이 내려 준다.
 *
 * 해석 묶음에 전체 기간과 모든 구간이 들어 있어 범위를 바꾸거나 섹션을 접었다 펴도 조회하지 않는다.
 * 실패했을 때만 retry로 다시 부르고, 화면을 떠나면 진행 중인 요청을 취소한다.
 */
export function useResultInterpretation(portfolioId: number, open: boolean) {
  // 한 번 열리면 계속 열린 것으로 본다. 닫았다 다시 열어도 받은 해석을 그대로 쓴다.
  const [requested, setRequested] = useState(open);
  if (open && !requested) setRequested(true);
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const key = `${portfolioId}:${attempt}`;

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    void getResultInterpretation(portfolioId, controller.signal)
      .then((data) => {
        if (data.portfolioId !== portfolioId) {
          throw new Error('요청한 포트폴리오와 다른 해석을 받았어요.');
        }
        setSettled({ key, outcome: 'success', data });
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === 'AbortError') {
          return;
        }
        setSettled({
          key,
          outcome: 'error',
          error:
            cause instanceof Error
              ? cause.message
              : '결과 해석을 불러오지 못했어요.',
        });
      });
    return () => controller.abort();
  }, [key, portfolioId, requested]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  let state: ResultInterpretationState;
  if (!requested) state = { status: 'idle' };
  else if (settled?.key !== key) state = { status: 'loading' };
  else if (settled.outcome === 'error')
    state = { status: 'error', error: settled.error };
  else state = { status: 'success', data: settled.data };

  return { state, retry };
}
