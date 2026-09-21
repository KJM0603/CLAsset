import { apiRequest } from '@/api/client';
import type { TutorTurnRequest, TutorTurnResponse } from './types';

/** AI 튜터 한 턴. 서버는 대화를 저장하지 않는다. */
export function postTutorTurn(body: TutorTurnRequest, signal?: AbortSignal) {
  return apiRequest<TutorTurnResponse>('/api/tutor/turns', {
    method: 'POST',
    body,
    signal,
  });
}
