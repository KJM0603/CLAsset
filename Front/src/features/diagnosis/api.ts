import { apiRequest } from '@/api/client';
import type {
  SubmitTestAnswersRequest,
  TestContentResponse,
  TestResultResponse,
} from '@/features/diagnosis/types';

export function getTestContent(): Promise<TestContentResponse> {
  return apiRequest('/api/test/content');
}

export function submitTestAnswers(
  request: SubmitTestAnswersRequest,
): Promise<TestResultResponse> {
  return apiRequest('/api/test/result', {
    method: 'POST',
    body: request,
  });
}
