import type {
  MatchedEconomicIssue,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';
import type {
  InterpretationChoice,
  InterpretationExplanation,
  InterpretationScope,
  ResultInterpretationResponse,
} from './types';

export const OVERVIEW_SCOPE_ID = 'P';
export const INTERPRETATION_SECTION_ID = 'result-interpretation';
/** 해석 섹션 끝에 늘 두는 문장. 같은 한계 문장은 한계 목록에서 다시 보여주지 않는다. */
export const PAST_RESULT_NOTICE =
  '과거 결과는 미래를 예측하거나 보장하지 않아요.';

/** 화면 번호 순서의 구간 범위 ID. 0부터 세면 I1, I2, I3이다(서버와 같은 규칙). */
export function intervalScopeId(index: number) {
  return `I${index + 1}`;
}

export function scopeLabel(scopeId: string) {
  if (scopeId === OVERVIEW_SCOPE_ID) return '전체 기간';
  const match = /^I(\d+)$/.exec(scopeId);
  return match ? `구간 ${match[1]}` : scopeId;
}

export function scopesOf(
  response: ResultInterpretationResponse,
): InterpretationScope[] {
  return [response.overview, ...response.intervals];
}

/** 고른 선택지가 먼저 보여 달라는 개념을 앞으로 옮기고, 나머지는 규칙이 고른 순서를 지킨다. */
export function orderExplanations(
  explanations: InterpretationExplanation[],
  choice: InterpretationChoice | null,
) {
  if (!choice) return explanations;
  const position = new Map(
    choice.followUpConceptIds.map((conceptId, index) => [conceptId, index]),
  );
  return explanations
    .map((explanation, index) => ({
      explanation,
      rank: position.get(explanation.conceptId) ?? position.size + index,
    }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ explanation }) => explanation);
}

/** 모든 이슈에 붙는 `*`와 각 이슈의 macroVariable로 함께 읽을 개념을 모은다. */
export function eventConceptIds(
  matched: MatchedEconomicIssue[],
  links: Record<string, string[]>,
) {
  if (matched.length === 0) return [];
  const ids = [
    ...(links['*'] ?? []),
    ...matched.flatMap((issue) =>
      issue.macroVariables.flatMap((code) => links[code] ?? []),
    ),
  ];
  return [...new Set(ids)];
}

export function findIssue(
  issues: ResultIssuesResponse | null,
  issueId: number,
) {
  return issues?.intervals
    .flatMap((interval) => interval.issues)
    .find((issue) => issue.issueId === issueId);
}

/** 결과 화면의 경제 이슈 상세 링크. 이슈 버전을 고정해 같은 원문을 다시 연다. */
export function issueDetailLink(
  portfolioId: number,
  issueId: number,
  issueDataVersion: string | null,
) {
  return {
    pathname: `/rehearsal/result/${portfolioId}/issues/${issueId}`,
    search: issueDataVersion
      ? `?${new URLSearchParams({ issueDataVersion })}`
      : '',
  };
}

export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * 구간 카드에서 해석을 열면 섹션으로 옮기고 섹션 제목에 포커스를 둔다. 키보드·스크린리더 사용자가
 * 새로 열린 해석부터 읽게 하려는 것이다. 움직임 줄이기 설정이면 바로 옮긴다.
 */
export function moveToInterpretation() {
  const section = document.getElementById(INTERPRETATION_SECTION_ID);
  if (!section) return;
  if (typeof section.scrollIntoView === 'function') {
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }
  section.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
}
