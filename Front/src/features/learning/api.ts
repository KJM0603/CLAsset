import { apiRequest } from '@/api/client';
import type { AssetResponse, AssetType } from '@/features/rehearsal/types';
import type {
  Chapter2AllocationRequest,
  Chapter2PracticeResult,
  Chapter2Situation,
  Chapter3BacktestRequest,
  Chapter3BacktestResponse,
  Chapter3ScenarioResponse,
  ChapterCompletion,
  ChapterContentResponse,
  LearningProgress,
  LearningStatus,
  LearningProgressRequest,
  LearningResponseRequest,
  LearningResponseResult,
} from './types';

export function getChapter1Content(signal?: AbortSignal) {
  return apiRequest<ChapterContentResponse>('/api/learning/chapters/1', {
    signal,
  });
}

export function getLearningProgress(signal?: AbortSignal) {
  return apiRequest<LearningProgress>('/api/learning/progress', { signal });
}

export function saveLearningProgress(body: LearningProgressRequest) {
  return apiRequest<void>('/api/learning/progress', { method: 'PUT', body });
}

/** elementId는 QUIZ의 questionId 또는 MATCHING의 matchingId다. */
export function saveLearningResponse(
  chapterId: number,
  elementId: string,
  body: LearningResponseRequest,
) {
  return apiRequest<LearningResponseResult>(
    `/api/learning/chapters/${chapterId}/responses/${encodeURIComponent(elementId)}`,
    { method: 'PUT', body },
  );
}

/** 전체 Chapter의 수료·해금 상태. 해금 판단은 이 값만 쓴다. */
export function getLearningStatus(signal?: AbortSignal) {
  return apiRequest<LearningStatus>('/api/learning/status', { signal });
}

/** 완료 조건은 화면이 판단하고, 서버는 사용자별 수료 이력만 남긴다. 중복 호출은 멱등이다. */
export function completeChapter(chapterId: number) {
  return apiRequest<ChapterCompletion>(
    `/api/learning/chapters/${chapterId}/complete`,
    { method: 'POST' },
  );
}

/** Chapter 2 실습 상황 목록. stage 순서대로 오며, 조건 카드와 영향 경로 표를 이 응답으로 그린다. */
export function getChapter2Situations(signal?: AbortSignal) {
  return apiRequest<Chapter2Situation[]>(
    '/api/learning/chapters/2/situations',
    { signal },
  );
}

/**
 * 상황 코드와 네 자산 비중(합 100)으로 내 배분과 비교 유형 넷을 계산한다.
 * 저장하지 않는 계산이라 201이 아니라 200이 온다.
 */
export function calculateChapter2Allocation(
  body: Chapter2AllocationRequest,
  signal?: AbortSignal,
) {
  return apiRequest<Chapter2PracticeResult>(
    '/api/learning/chapters/2/allocation',
    { method: 'POST', body, signal },
  );
}

/** Chapter 3 시나리오와 고정 투자 조건. MVP의 scenarioId는 SCENARIO_01 하나다. */
export function getChapter3Scenario(scenarioId: string, signal?: AbortSignal) {
  return apiRequest<Chapter3ScenarioResponse>(
    `/api/learning/chapters/3/scenarios/${encodeURIComponent(scenarioId)}`,
    { signal },
  );
}

/** 기간은 서버가 시나리오에서 가져오므로 startDate·endDate를 보내지 않는다. */
export function getChapter3Assets(
  scenarioId: string,
  type: AssetType,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ type });
  return apiRequest<AssetResponse[]>(
    `/api/learning/chapters/3/scenarios/${encodeURIComponent(scenarioId)}/assets?${query}`,
    { signal },
  );
}

/**
 * Chapter 3 전용 실행. 결과를 저장하지 않으므로 응답에 portfolioId가 없고,
 * 기간·초기 투자금·운용 조건은 서버가 시나리오에서 가져온다.
 */
export async function runChapter3Backtest(
  scenarioId: string,
  body: Chapter3BacktestRequest,
): Promise<Chapter3BacktestResponse> {
  const result = await apiRequest<{
    execution: Chapter3BacktestResponse;
    tutorToken: string | null;
  }>(`/api/tutor/learning/backtests/${encodeURIComponent(scenarioId)}`, {
    method: 'POST',
    body,
  });
  return { ...result.execution, tutorToken: result.tutorToken };
}
