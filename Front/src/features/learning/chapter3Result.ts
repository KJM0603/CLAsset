import type { Chapter3BacktestResponse } from './types';

/**
 * Chapter 3 전체 결과는 영구 저장하지 않아 URL로 되불러올 수 없다.
 * 튜터용 요약은 서버에서 잠시 보관하며 이 응답의 tutorToken으로만 조회한다.
 * 실행한 탭이 응답을 그대로 들고 있다가 결과 화면에 넘긴다.
 */
function resultKey(scenarioId: string) {
  return `chapter3:${scenarioId}:backtest-result`;
}

export function chapter3ResultPath(scenarioId: string) {
  return `/learning/chapter3/${encodeURIComponent(scenarioId)}/result`;
}

/** 저장하지 못하면 결과 화면이 빈손이 되므로 실행 실패로 다뤄야 한다. */
export function writeChapter3Result(
  scenarioId: string,
  result: Chapter3BacktestResponse,
) {
  window.sessionStorage.setItem(resultKey(scenarioId), JSON.stringify(result));
}

export function readChapter3Result(
  scenarioId: string,
): Chapter3BacktestResponse | null {
  try {
    const raw = window.sessionStorage.getItem(resultKey(scenarioId));
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return isChapter3Result(value) ? value : null;
  } catch {
    return null;
  }
}

/** 탭에 남은 값이라 형태를 믿지 않는다. 화면이 반드시 읽는 필드만 확인한다. */
function isChapter3Result(value: unknown): value is Chapter3BacktestResponse {
  if (typeof value !== 'object' || value === null) return false;
  const result = value as Partial<Chapter3BacktestResponse>;
  return (
    typeof result.scenario?.scenarioId === 'string' &&
    typeof result.result?.finalValue === 'number' &&
    Array.isArray(result.allocation?.assetClassAllocations) &&
    Array.isArray(result.result.endAssetRatios) &&
    Array.isArray(result.graph?.points) &&
    Array.isArray(result.comparisons)
  );
}
