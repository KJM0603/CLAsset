import { afterEach, expect, it, vi } from 'vitest';
import {
  getIssueDetail,
  getResultGraph,
  getResultIssues,
  loadRehearsalResult,
} from './api';
import { handleMockRequest } from '@/mocks/handlers';
import {
  mockExecutionResult,
  mockResultGraph,
  mockResultIssues,
} from '@/mocks/handlers/rehearsal';

afterEach(() => vi.unstubAllGlobals());

it('결과 구간 이슈와 버전 고정 상세 API 계약을 사용한다', async () => {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const response = await handleMockRequest(
      new Request(`http://localhost${path}`, init),
      '',
    );
    if (!response) throw new Error('mock route missing');
    return response;
  });
  vi.stubGlobal('fetch', fetch);

  const issues = await getResultIssues(1);
  const detail = await getIssueDetail(202003110001, 'fixture-handoff.v2');

  expect(issues).toEqual(mockResultIssues);
  expect(detail.issueDataVersion).toBe('fixture-handoff.v2');
  expect(detail.issueId).toBe(202003110001);
  expect(fetch.mock.calls[0]?.[0]).toBe('/api/result/issues?portfolioId=1');
  expect(fetch.mock.calls[1]?.[0]).toBe(
    '/api/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  );
});

it('URL 복원용 결과와 그래프 API 계약을 사용한다', async () => {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const response = await handleMockRequest(
      new Request(`http://localhost${path}`, init),
      '',
    );
    if (!response) throw new Error('mock route missing');
    return response;
  });
  vi.stubGlobal('fetch', fetch);

  expect(await loadRehearsalResult(1)).toEqual(mockExecutionResult);
  expect(await getResultGraph(1)).toEqual(mockResultGraph);
  expect(fetch.mock.calls[0]?.[0]).toBe('/api/result/load?portfolioId=1');
  expect(fetch.mock.calls[1]?.[0]).toBe('/api/result/graph?portfolioId=1');
});
