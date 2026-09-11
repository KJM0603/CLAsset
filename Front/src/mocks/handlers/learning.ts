import type { LearningProgress } from '@/features/learning/types';
import { mockLearningContent } from '@/mocks/data/learning';
import type { MockScenario } from '@/mocks/scenario';

// 개발 서버가 살아 있는 동안만 유지되는 진도. 서버와 같은 미시작 초기값이다.
let progress: LearningProgress = { chapterId: 1, bundleId: null, pageId: null };

export async function handleLearningRequest(
  request: Request,
  scenario: MockScenario | null,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/learning/progress') {
    if (request.method === 'GET') return Response.json(progress);
    if (request.method !== 'PUT') return null;
    progress = (await request.json()) as LearningProgress;
    return new Response(null, { status: 204 });
  }
  if (request.method !== 'GET' || pathname !== '/api/learning/chapters/1')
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
