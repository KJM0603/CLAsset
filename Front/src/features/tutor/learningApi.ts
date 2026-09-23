import { apiRequest } from '@/api/client';
import type { InterpretationScope } from '@/features/interpretation/types';
import type { Chapter2AllocationRequest } from '@/features/learning/types';
import type { TutorPrior, TutorTurnResponse } from './types';

export type LearningTutorTarget =
  | { mode: 'C1'; pageId: string }
  | { mode: 'C2_PRE'; situation: string }
  | { mode: 'C2_RESULT'; practice: Chapter2AllocationRequest }
  | { mode: 'C3_PRE'; scenarioId: string }
  | { mode: 'C3_RESULT'; scenarioId: string; resultToken: string };

export interface LearningTutorReply {
  scope: Omit<InterpretationScope, 'startDate' | 'endDate' | 'keyFactId'> & {
    startDate: string | null;
    endDate: string | null;
    keyFactId: string | null;
  };
  response: TutorTurnResponse;
}

export function getLearningTutorCapabilities(signal: AbortSignal) {
  return apiRequest<{ tutorAvailable: boolean }>(
    '/api/tutor/learning/capabilities',
    { signal },
  );
}

export function postLearningTutorTurn(
  target: LearningTutorTarget,
  message: string,
  prior: TutorPrior[],
  signal: AbortSignal,
  searchTopic?: string,
) {
  return apiRequest<LearningTutorReply>('/api/tutor/learning/turns', {
    method: 'POST',
    body: {
      ...target,
      message,
      prior,
      ...(searchTopic ? { searchTopic } : {}),
    },
    signal,
  });
}
