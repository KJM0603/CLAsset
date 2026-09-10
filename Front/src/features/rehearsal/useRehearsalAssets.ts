import { useEffect, useMemo, useRef, useState } from 'react';
import { getRehearsalAssets } from './api';
import { isValidDate } from './rehearsalForm';
import type { AssetResponse, AssetType } from './types';

interface Query {
  key: object;
  items: AssetResponse[];
  status: 'loading' | 'success' | 'error';
  error?: string;
}
export function useRehearsalAssets(startDate: string) {
  const [queries, setQueries] = useState<Partial<Record<AssetType, Query>>>({});
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  // 날짜를 A → B → A로 되돌려도 이전 A 응답을 재사용하지 않는다.
  const key = useMemo(() => ({ startDate, retry }), [startDate, retry]);
  useEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    if (isValidDate(startDate)) {
      for (const type of ['ETF', 'STOCK'] as const) {
        getRehearsalAssets(type, startDate, controller.signal)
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
  }, [startDate, key]);
  const get = (type: AssetType): Query =>
    queries[type]?.key === key
      ? queries[type]!
      : { key, items: [], status: 'loading' };
  return {
    etf: get('ETF'),
    stocks: get('STOCK'),
    retry: () => setRetry((value) => value + 1),
    ready:
      isValidDate(startDate) &&
      get('ETF').status === 'success' &&
      get('STOCK').status === 'success',
  };
}
