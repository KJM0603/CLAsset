const mockScenarios = [
  'learning-content-delay',
  'learning-content-error',
  'learning-status-delay',
  'learning-status-error',
  'chapter3-scenario-delay',
  'chapter3-scenario-error',
  'chapter3-scenario-not-found',
  'chapter3-asset-empty',
  'chapter3-asset-error',
  'chapter3-asset-delay',
  'chapter3-backtest-delay',
  'chapter3-backtest-error',
  'chapter3-backtest-504',
  'rehearsal-asset-empty',
  'rehearsal-asset-error',
  'rehearsal-asset-delay',
  'rehearsal-backtest-error',
  'rehearsal-backtest-delay',
  'rehearsal-backtest-502',
  'rehearsal-backtest-503',
  'rehearsal-backtest-504',
  'rehearsal-archive-empty',
  'rehearsal-archive-error',
  'rehearsal-archive-delay',
  'content-delay',
  'content-error',
  'result-delay',
  'result-error',
  'test-version-mismatch',
  'result-load-delay',
  'result-load-error',
  'result-graph-delay',
  'result-graph-error',
  'result-comparison-delay',
  'result-comparison-error',
  'result-comparison-empty',
  'result-interpretation-delay',
  'result-interpretation-error',
  'tutor-delay',
  'tutor-fallback',
  'tutor-disabled',
  'tutor-rate-limited',
  'tutor-busy',
] as const;

export type MockScenario = (typeof mockScenarios)[number];

/** 시나리오는 API 요청이 아니라 목 모드로 열어 둔 페이지 URL의 쿼리에서 읽는다. */
export function getMockScenario(search: string): MockScenario | null {
  const value = new URLSearchParams(search).get('mockScenario');
  return mockScenarios.find((scenario) => scenario === value) ?? null;
}
