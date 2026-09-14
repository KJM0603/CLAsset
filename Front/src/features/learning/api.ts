import { apiRequest } from '@/api/client';
import type {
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
