import { apiRequest } from '@/api/client';
import type {
  Chapter2AllocationRequest,
  Chapter2PracticeResult,
  Chapter2Situation,
  ChapterCompletion,
  ChapterContentResponse,
  LearningProgress,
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
    {
      signal,
    },
  );
}

/**
 * 상황 코드와 네 자산 비중(합 100)으로 내 배분과 비교 A·B를 계산한다.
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
