import { useEffect, useMemo, useRef, useState } from 'react';
import { getRehearsalAssets } from './api';
import { isValidDate, REHEARSAL_POLICY } from './rehearsalForm';
import type { AssetResponse, AssetType } from './types';

interface Query {
  key: object;
  items: AssetResponse[];
  status: 'loading' | 'success' | 'error';
  error?: string;
}

type AssetFetch = (
  type: AssetType,
  signal: AbortSignal,
) => Promise<AssetResponse[]>;

/**
 * ETF와 단일종목 목록을 함께 조회한다.
 *
 * @param identity 조회 조건의 정체성. 달라지면 다시 조회하고, null이면 조회하지 않는다.
 * @param fetch 유형별 조회 함수. 매 렌더 새로 만들어도 재조회를 일으키지 않는다.
 */
export function useAssetQueries(identity: string | null, fetch: AssetFetch) {
  const [queries, setQueries] = useState<Partial<Record<AssetType, Query>>>({});
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const latestFetch = useRef(fetch);
  // 조건을 A → B → A로 되돌려도 이전 A 응답을 재사용하지 않는다.
  const key = useMemo(() => ({ identity, retry }), [identity, retry]);
  useEffect(() => {
    latestFetch.current = fetch;
  });
  useEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    if (identity !== null) {
      for (const type of ['ETF', 'STOCK'] as const) {
        latestFetch
          .current(type, controller.signal)
          .then((items) => {
            if (!controller.signal.aborted && generation.current === current)
              setQueries((previous) => ({
                ...previous,
                [type]: { key, items, status: 'success' },
              }));
          })
          .catch((error: unknown) => {
            if (!controller.signal.aborted && generation.current === current)
              setQueries((previous) => ({
                ...previous,
                [type]: {
                  key,
                  items: [],
                  status: 'error',
                  error:
                    error instanceof Error
                      ? error.message
                      : '종목을 불러오지 못했습니다.',
                },
              }));
          });
      }
    }
    return () => controller.abort();
  }, [identity, key]);
  const get = (type: AssetType): Query =>
    queries[type]?.key === key
      ? queries[type]!
      : { key, items: [], status: 'loading' };
  return {
    etf: get('ETF'),
    stocks: get('STOCK'),
    retry: () => setRetry((value) => value + 1),
    ready:
      identity !== null &&
      get('ETF').status === 'success' &&
      get('STOCK').status === 'success',
  };
}

/** 전략 실험실은 사용자가 고른 전체 분석 기간을 기준으로 조회한다. */
export function useRehearsalAssets(startDate: string, endDate: string) {
  const periodIsValid =
    isValidDate(startDate) &&
    isValidDate(endDate) &&
    startDate >= REHEARSAL_POLICY.supportStart &&
    endDate <= REHEARSAL_POLICY.supportEnd &&
    startDate <= endDate;
  return useAssetQueries(
    periodIsValid ? `${startDate}:${endDate}` : null,
    (type, signal) => getRehearsalAssets(type, startDate, endDate, signal),
  );
}
