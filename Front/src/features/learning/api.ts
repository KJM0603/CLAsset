import { apiRequest } from '@/api/client';
import type {
  ChapterContentResponse,
  LearningProgress,
  LearningProgressRequest,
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
