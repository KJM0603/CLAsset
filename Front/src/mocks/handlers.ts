import { handleAuthRequest } from '@/mocks/handlers/auth';
import { handleInterpretationRequest } from '@/mocks/handlers/interpretation';
import { handleLearningRequest } from '@/mocks/handlers/learning';
import { handleRehearsalRequest } from '@/mocks/handlers/rehearsal';
import { handleTestRequest } from '@/mocks/handlers/test';
import { handleTutorRequest } from '@/mocks/handlers/tutor';
import { getMockScenario } from '@/mocks/scenario';

/**
 * 목 API 진입점. 개발 서버 미들웨어가 호출한다.
 * 담당하지 않는 요청은 null을 반환해 실제 프록시로 넘긴다.
 *
 * @param pageSearch 요청을 보낸 페이지 URL의 쿼리 문자열. 시나리오를 여기서 읽는다.
 */
export async function handleMockRequest(
  request: Request,
  pageSearch: string,
): Promise<Response | null> {
  const authResponse = await handleAuthRequest(request);
  return (
    authResponse ??
    (await handleLearningRequest(request, getMockScenario(pageSearch))) ??
    (await handleRehearsalRequest(request, getMockScenario(pageSearch))) ??
    (await handleInterpretationRequest(request, getMockScenario(pageSearch))) ??
    (await handleTutorRequest(request, getMockScenario(pageSearch))) ??
    handleTestRequest(request, getMockScenario(pageSearch))
  );
}
