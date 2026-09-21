import type { Chapter2Situation } from './types';

/**
 * Chapter 2 상황 클리어 기록. 상황은 서버가 준 stage 순서대로 하나씩 클리어한다.
 * 기록은 상황 코드로 남긴다. 반응표에서 상황 순서가 바뀌어도 이미 마친 상황은 그대로다.
 */
const CLEARED_KEY_PREFIX = 'classet.learning.chapter2-cleared';

function clearedKey(userId: number) {
  return `${CLEARED_KEY_PREFIX}.${userId}`;
}

export function readClearedSituations(userId: number | undefined): string[] {
  if (userId === undefined || typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(clearedKey(userId)) ?? '[]',
    );
    if (!Array.isArray(value)) return [];
    return value.filter((code): code is string => typeof code === 'string');
  } catch {
    return [];
  }
}

/** ponytail: 진도 API가 C2-01~C2-04 단계를 받기 시작하면 이 브라우저 기록을 걷어낸다. */
export function markSituationCleared(userId: number | undefined, code: string) {
  if (userId === undefined || typeof window === 'undefined') return;
  const cleared = readClearedSituations(userId);
  if (cleared.includes(code)) return;
  try {
    window.localStorage.setItem(
      clearedKey(userId),
      JSON.stringify([...cleared, code]),
    );
  } catch {
    // 브라우저 저장이 막혀도 이번 상황 진행은 막지 않는다.
  }
}

/** 아직 마치지 않은 첫 상황. 네 상황을 모두 마쳤으면 마지막 상황을 다시 보여준다. */
export function currentSituation(
  situations: Chapter2Situation[],
  cleared: string[],
): Chapter2Situation | null {
  if (situations.length === 0) return null;
  return (
    situations.find((situation) => !cleared.includes(situation.code)) ??
    situations[situations.length - 1]
  );
}

/** 목록 순서상 마지막 상황인지. 수료 판단이 아니라 이미 수료한 사람의 나갈 문에만 쓴다. */
export function isLastSituation(situations: Chapter2Situation[], code: string) {
  return situations[situations.length - 1]?.code === code;
}

/** 배분 화면 주소. 코드를 주면 그 상황을, 비우면 아직 마치지 않은 첫 상황을 연다. */
export function situationPath(code?: string) {
  return code
    ? `/learning/chapters/2/${encodeURIComponent(code)}`
    : '/learning/chapters/2';
}

/** 목록에서 이 상황 바로 앞 상황. 첫 상황이거나 목록에 없으면 null. */
export function previousSituation(
  situations: Chapter2Situation[],
  code: string,
): Chapter2Situation | null {
  const index = situations.findIndex((situation) => situation.code === code);
  return index > 0 ? situations[index - 1] : null;
}

/** 목록에서 이 상황 바로 뒤 상황. 마지막이거나 목록에 없으면 null. */
export function nextSituation(
  situations: Chapter2Situation[],
  code: string,
): Chapter2Situation | null {
  const index = situations.findIndex((situation) => situation.code === code);
  return index >= 0 && index < situations.length - 1
    ? situations[index + 1]
    : null;
}

/** 모든 상황을 마쳤는지. Chapter 2 수료 조건이다. */
export function allSituationsCleared(
  situations: Chapter2Situation[],
  cleared: string[],
) {
  return (
    situations.length > 0 &&
    situations.every((situation) => cleared.includes(situation.code))
  );
}
