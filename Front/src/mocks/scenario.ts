const mockScenarios = [
  'content-delay',
  'content-error',
  'result-delay',
  'result-error',
] as const;

export type MockScenario = (typeof mockScenarios)[number];

export function getMockScenario(
  search = window.location.search,
): MockScenario | null {
  const value = new URLSearchParams(search).get('mockScenario');
  return mockScenarios.find((scenario) => scenario === value) ?? null;
}
