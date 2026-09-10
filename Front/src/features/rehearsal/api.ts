import { apiRequest } from '@/api/client';
import type {
  AssetResponse,
  AssetType,
  ArchiveListResponse,
  ArchiveLoadResponse,
  BacktestRequest,
  ExecutionResultResponse,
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

export function getRehearsalAssets(
  type: AssetType,
  startDate: string,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ type, startDate });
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
