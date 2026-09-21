import { apiRequest } from '@/api/client';
import type { ResultInterpretationResponse } from './types';

/** 저장된 실행 결과의 해석(계산 사실·개념 설명·한계·성찰 질문)을 조회한다. DB에 쓰지 않는다. */
export function getResultInterpretation(
  portfolioId: number,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ResultInterpretationResponse>(
    `/api/result/interpretation?${query}`,
    { signal },
  );
}
