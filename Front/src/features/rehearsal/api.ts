import { apiRequest } from '@/api/client';
import type {
  AssetResponse,
  AssetType,
  ArchiveDeleteResponse,
  ArchiveListResponse,
  ArchiveLoadResponse,
  BacktestRequest,
  ExecutionResultResponse,
  IssueDetailResponse,
  ResultComparisonResponse,
  ResultGraphResponse,
  ResultIssuesResponse,
  SavePortfolioRequest,
  SavePortfolioResponse,
} from './types';

export function getArchiveList(signal?: AbortSignal) {
  return apiRequest<ArchiveListResponse>('/api/archive/list', { signal });
}

export function loadArchivePortfolio(
  portfolioId: number,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ArchiveLoadResponse>(`/api/archive/load?${query}`, {
    signal,
  });
}

export function deleteArchivePortfolio(portfolioId: number) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ArchiveDeleteResponse>(`/api/archive/delete?${query}`, {
    method: 'PUT',
  });
}

export function getRehearsalAssets(
  type: AssetType,
  startDate: string,
  endDate: string,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ type, startDate, endDate });
  return apiRequest<AssetResponse[]>(`/api/rehearsal/asset?${query}`, {
    signal,
  });
}

export function runBacktest(body: BacktestRequest) {
  return apiRequest<ExecutionResultResponse>('/api/rehearsal/backtest', {
    method: 'POST',
    body,
  });
}

export function loadRehearsalResult(portfolioId: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ExecutionResultResponse>(`/api/result/load?${query}`, {
    signal,
  });
}

export function getResultGraph(portfolioId: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ResultGraphResponse>(`/api/result/graph?${query}`, {
    signal,
  });
}

export function getResultIssues(portfolioId: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ResultIssuesResponse>(`/api/result/issues?${query}`, {
    signal,
  });
}

export function getIssueDetail(
  issueId: number,
  issueDataVersion?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams();
  if (issueDataVersion) query.set('issueDataVersion', issueDataVersion);
  const suffix = query.size > 0 ? `?${query}` : '';
  return apiRequest<IssueDetailResponse>(`/api/issues/${issueId}${suffix}`, {
    signal,
  });
}

export function saveRehearsalResult(body: SavePortfolioRequest) {
  return apiRequest<SavePortfolioResponse>('/api/result/save', {
    method: 'PUT',
    body,
  });
}

export function getResultComparison(portfolioId: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ portfolioId: String(portfolioId) });
  return apiRequest<ResultComparisonResponse>(
    `/api/result/comparison?${query}`,
    { signal },
  );
}
