import type { ResultInterpretationResponse } from '@/features/interpretation/types';
import { mockInterpretationOf } from '@/mocks/data/interpretation';
import {
  findMockExecutionResult,
  mockExecutionResult,
} from '@/mocks/handlers/rehearsal';
import type { MockScenario } from '@/mocks/scenario';

/** `/rehearsal/result/1`의 결과 해석. 구간 ID는 mockExecutionResult와 같다(1, 2). */
export const mockResultInterpretation: ResultInterpretationResponse =
  mockInterpretationOf(mockExecutionResult);

const fail = (status: number, code: string, message: string) =>
  Response.json({ status, code, message }, { status });

/** 목 실행 결과가 있는 Portfolio의 해석 묶음. 없으면 null */
export function mockInterpretationFor(portfolioId: number) {
  const execution = findMockExecutionResult(portfolioId);
  return execution ? mockInterpretationOf(execution) : null;
}

export async function handleInterpretationRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.pathname !== '/api/result/interpretation'
  ) {
    return null;
  }
  if (scenario === 'result-interpretation-delay') {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  if (scenario === 'result-interpretation-error') {
    return fail(
      500,
      'INTERNAL_SERVER_ERROR',
      '서버 오류가 발생했습니다. 다시 시도해 주세요.',
    );
  }
  const portfolioId = Number(url.searchParams.get('portfolioId'));
  if (!Number.isSafeInteger(portfolioId) || portfolioId <= 0) {
    return fail(400, 'INVALID_REQUEST', '요청 값을 확인해 주세요.');
  }
  if (portfolioId === 403) {
    return fail(
      403,
      'PORTFOLIO_ACCESS_DENIED',
      '이 포트폴리오에 접근할 수 없습니다.',
    );
  }
  const pack = mockInterpretationFor(portfolioId);
  return pack
    ? Response.json(pack)
    : fail(404, 'RESULT_NOT_FOUND', '결과를 찾을 수 없습니다.');
}
