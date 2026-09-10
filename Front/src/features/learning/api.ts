import { apiRequest } from '@/api/client';
import type { ChapterContentResponse } from './types';

export function getChapter1Content(signal?: AbortSignal) {
  return apiRequest<ChapterContentResponse>('/api/learning/chapters/1', {
    signal,
  });
}
