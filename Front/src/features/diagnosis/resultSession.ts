import type {
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';

export const DIAGNOSIS_RESULT_STORAGE_KEY = 'diagnosis:v4:test-result';

/**
 * 4/4 결과로 Chapter 1을 건너뛰는 것은 한 번만 쓸 수 있다. 이 표시가 남아 있으면 지난 결과를
 * 다시 쓰지 못한다. 결과는 뒤로 가기로 되살아나는 history state에도 남아 있어, 저장값을 지우는
 * 것만으로는 막히지 않기 때문이다. 다시 풀면(clearTestResult) 표시도 같이 사라진다.
 */
const DIAGNOSIS_RESULT_CONSUMED_KEY = 'diagnosis:v4:result-consumed';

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

export function isTestResultConsumed(): boolean {
  try {
    return (
      window.sessionStorage.getItem(DIAGNOSIS_RESULT_CONSUMED_KEY) !== null
    );
  } catch {
    return false;
  }
}

/** 결과를 다 썼다고 표시하고 저장값을 비운다. Chapter 1 수료가 남은 뒤에 부른다. */
export function consumeTestResult() {
  try {
    window.sessionStorage.setItem(DIAGNOSIS_RESULT_CONSUMED_KEY, 'true');
  } catch {
    // 저장이 막혀도 수료 처리는 이미 끝났으므로 흐름을 멈추지 않는다.
  }
  try {
    window.sessionStorage.removeItem(DIAGNOSIS_RESULT_STORAGE_KEY);
  } catch {
    // 위와 같다.
  }
}

export function readTestResult(): TestResultResponse | null {
  if (isTestResultConsumed()) return null;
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

/** 다시 풀기 전에 지난 회차를 비운다. 사용 표시도 지워 새 결과를 다시 쓸 수 있게 한다. */
export function clearTestResult() {
  for (const key of [
    DIAGNOSIS_RESULT_STORAGE_KEY,
    DIAGNOSIS_RESULT_CONSUMED_KEY,
  ]) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // 저장소 접근 실패가 다시 시작 동작을 막지 않게 한다.
    }
  }
}
