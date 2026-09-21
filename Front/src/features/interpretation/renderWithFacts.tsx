import { Fragment, type ReactNode } from 'react';
import { percent, percentPoint, valueTone } from '@/features/rehearsal/format';
import type { InterpretationFact } from './types';

/** `{{factId}}` 자리표시자. 앞뒤 공백은 너그럽게 받는다. */
const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;
export const MISSING_VALUE = '—';

type FactValue = Pick<InterpretationFact, 'value' | 'unit'>;

/**
 * 사실 값을 화면 표기로 바꾼다. 서버와 화면의 반올림이 어긋나지 않게 숫자 포맷은 여기서만 한다.
 * RATE는 부호 있는 %, RATE_POINT는 부호 있는 %p, WEIGHT는 부호 없는 % 소수 한 자리다.
 */
export function formatFactValue(fact: FactValue) {
  if (typeof fact.value !== 'number' || !Number.isFinite(fact.value)) {
    return MISSING_VALUE;
  }
  switch (fact.unit) {
    case 'RATE':
      return percent(fact.value);
    case 'RATE_POINT':
      return percentPoint(fact.value);
    case 'WEIGHT':
      return `${(fact.value * 100).toFixed(1)}%`;
    default:
      return MISSING_VALUE;
  }
}

/** 수익률·기여는 부호에 따라 색을 입히고, 방향이 없는 비중은 기본 글자색을 쓴다. */
export function factValueTone(fact: FactValue) {
  return fact.unit === 'WEIGHT' || !Number.isFinite(fact.value)
    ? 'text-text-1'
    : valueTone(fact.value);
}

/**
 * 문장의 `{{factId}}`를 사실 값으로 바꿔 React 노드 목록으로 돌려준다.
 * 서버·AI 문장은 텍스트로만 렌더하고 HTML로 해석하지 않는다. 모르는 ID는 "—"로 둔다.
 */
export function renderWithFacts(
  text: string | null | undefined,
  facts: readonly InterpretationFact[],
): ReactNode[] {
  if (!text) return [];
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const start = match.index;
    if (start > cursor) {
      nodes.push(
        <Fragment key={`t${cursor}`}>{text.slice(cursor, start)}</Fragment>,
      );
    }
    const fact = byId.get(match[1] ?? '');
    nodes.push(
      fact ? (
        <span
          key={`f${start}`}
          className={`font-semibold ${factValueTone(fact)}`}
        >
          {formatFactValue(fact)}
        </span>
      ) : (
        <Fragment key={`f${start}`}>{MISSING_VALUE}</Fragment>
      ),
    );
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    nodes.push(<Fragment key={`t${cursor}`}>{text.slice(cursor)}</Fragment>);
  }
  return nodes;
}
