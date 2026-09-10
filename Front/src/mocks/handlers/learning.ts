import { mockLearningContent } from '@/mocks/data/learning';
import type { MockScenario } from '@/mocks/scenario';

export async function handleLearningRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  if (
    request.method !== 'GET' ||
    new URL(request.url).pathname !== '/api/learning/chapters/1'
  )
    return null;
  if (scenario === 'learning-content-delay')
    await new Promise((resolve) => setTimeout(resolve, 2000));
  if (scenario === 'learning-content-error')
    return Response.json(
      {
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: '학습 콘텐츠를 불러오지 못했습니다.',
      },
      { status: 500 },
    );
  return Response.json(mockLearningContent);
}
