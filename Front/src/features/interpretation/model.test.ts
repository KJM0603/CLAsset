import { describe, expect, it } from 'vitest';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import {
  eventConceptIds,
  findIssue,
  intervalScopeId,
  issueDetailLink,
  orderExplanations,
  scopeLabel,
} from './model';
import type { InterpretationChoice, InterpretationExplanation } from './types';

const explanations: InterpretationExplanation[] = [
  { ruleId: 'I1', conceptId: 'C.MDD_DEFINITION', reasonFactIds: [] },
  { ruleId: 'I3', conceptId: 'C.DIVERSIFICATION_OFFSET', reasonFactIds: [] },
  { ruleId: 'I6', conceptId: 'C.GOLD_ROLE', reasonFactIds: [] },
];

const choice = (followUpConceptIds: string[]): InterpretationChoice => ({
  id: 'UNEXPECTED',
  label: '예상과 달랐어요',
  followUpConceptIds,
  easier: false,
});

describe('결과 해석 도우미', () => {
  it('구간 범위 ID와 탭 이름을 화면 번호 순서로 만든다', () => {
    expect(intervalScopeId(0)).toBe('I1');
    expect(intervalScopeId(2)).toBe('I3');
    expect(scopeLabel('P')).toBe('전체 기간');
    expect(scopeLabel('I2')).toBe('구간 2');
  });

  it('고른 선택지의 개념을 앞으로 옮기고 나머지는 규칙 순서를 지킨다', () => {
    expect(orderExplanations(explanations, null)).toBe(explanations);
    expect(
      orderExplanations(
        explanations,
        choice(['C.GOLD_ROLE', 'C.DIVERSIFICATION_OFFSET']),
      ).map((item) => item.conceptId),
    ).toEqual(['C.GOLD_ROLE', 'C.DIVERSIFICATION_OFFSET', 'C.MDD_DEFINITION']);
    expect(
      orderExplanations(explanations, choice(['C.UNKNOWN'])).map(
        (item) => item.conceptId,
      ),
    ).toEqual(['C.MDD_DEFINITION', 'C.DIVERSIFICATION_OFFSET', 'C.GOLD_ROLE']);
  });

  it('이슈가 있을 때만 * 와 macroVariable 개념을 중복 없이 모은다', () => {
    const links = {
      '*': ['C.DATE_OVERLAP_NOT_CAUSE'],
      RISK_OFF: ['C.CORRELATION_UNSTABLE'],
      CREDIT_RISK: ['C.CORRELATION_UNSTABLE'],
    };
    const [issue] = mockResultIssues.intervals[0]!.issues;

    expect(eventConceptIds([], links)).toEqual([]);
    expect(
      eventConceptIds(
        [issue!, { ...issue!, macroVariables: ['CREDIT_RISK', 'UNKNOWN'] }],
        links,
      ),
    ).toEqual(['C.DATE_OVERLAP_NOT_CAUSE', 'C.CORRELATION_UNSTABLE']);
  });

  it('이슈를 ID로 찾고 이슈 버전을 고정한 상세 링크를 만든다', () => {
    expect(findIssue(mockResultIssues, 202003110001)?.title).toBe(
      'WHO의 코로나19 팬데믹 선언',
    );
    expect(findIssue(mockResultIssues, 1)).toBeUndefined();
    expect(findIssue(null, 202003110001)).toBeUndefined();
    expect(issueDetailLink(1, 7, 'fixture-handoff.v2')).toEqual({
      pathname: '/rehearsal/result/1/issues/7',
      search: '?issueDataVersion=fixture-handoff.v2',
    });
    expect(issueDetailLink(1, 7, null).search).toBe('');
  });
});
