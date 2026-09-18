import type {
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';

export const DIAGNOSIS_RESULT_STORAGE_KEY = 'diagnosis:v4:test-result';

const tendencyTypes: readonly TendencyType[] = [
  'CONSERVATIVE',
  'MODERATE',
  'GROWTH',
  'AGGRESSIVE',
];

const journeyQuestionIds = ['TQ-01', 'TQ-04', 'TQ-06', 'TQ-08'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isTestResultResponse(
  value: unknown,
): value is TestResultResponse {
  if (
    !isRecord(value) ||
    !isRecord(value.tendency) ||
    !isRecord(value.knowledge) ||
    !Array.isArray(value.journeySummaries) ||
    !Array.isArray(value.unfamiliarConcepts)
  ) {
    return false;
  }

  const { tendency, knowledge } = value;
  const validTendency =
    typeof tendency.type === 'string' &&
    tendencyTypes.includes(tendency.type as TendencyType) &&
    isNonEmptyString(tendency.name) &&
    isNonEmptyString(tendency.description);
  const validKnowledge =
    Number.isInteger(knowledge.correctCount) &&
    Number.isInteger(knowledge.totalCount) &&
    knowledge.totalCount === 4 &&
    typeof knowledge.correctCount === 'number' &&
    knowledge.correctCount >= 0 &&
    knowledge.correctCount <= knowledge.totalCount;
  const validJourney =
    value.journeySummaries.length === journeyQuestionIds.length &&
    value.journeySummaries.every(
      (summary, index) =>
        isRecord(summary) &&
        summary.questionId === journeyQuestionIds[index] &&
        isNonEmptyString(summary.text),
    );
  const validConcepts = value.unfamiliarConcepts.every(
    (concept) =>
      isRecord(concept) &&
      isNonEmptyString(concept.conceptTag) &&
      Number.isInteger(concept.chapter) &&
      Number.isInteger(concept.bundle) &&
      (concept.pageId === undefined || isNonEmptyString(concept.pageId)),
  );

  return (
    value.contentVersion === 'v4' &&
    validTendency &&
    validKnowledge &&
    validJourney &&
    validConcepts
  );
}

export function writeTestResult(result: TestResultResponse): boolean {
  try {
    window.sessionStorage.setItem(
      DIAGNOSIS_RESULT_STORAGE_KEY,
      JSON.stringify(result),
    );
    return true;
  } catch {
    return false;
  }
}

export function readTestResult(): TestResultResponse | null {
  try {
    const raw = window.sessionStorage.getItem(DIAGNOSIS_RESULT_STORAGE_KEY);
    if (raw === null) return null;

    const value: unknown = JSON.parse(raw);
    if (isTestResultResponse(value)) return value;

    window.sessionStorage.removeItem(DIAGNOSIS_RESULT_STORAGE_KEY);
    return null;
  } catch {
    try {
      window.sessionStorage.removeItem(DIAGNOSIS_RESULT_STORAGE_KEY);
    } catch {
      // 저장소 접근 실패 시에도 결과 화면이 중단되지 않게 한다.
    }
    return null;
  }
}

export function clearTestResult() {
  try {
    window.sessionStorage.removeItem(DIAGNOSIS_RESULT_STORAGE_KEY);
  } catch {
    // 저장소 접근 실패가 다시 시작 동작을 막지 않게 한다.
  }
}
