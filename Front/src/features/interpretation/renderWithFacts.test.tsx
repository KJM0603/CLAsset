// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { formatFactValue, renderWithFacts } from './renderWithFacts';
import type { InterpretationFact } from './types';

afterEach(cleanup);

const facts: InterpretationFact[] = [
  {
    id: 'P.RETURN',
    kind: 'PORTFOLIO_RETURN',
    asset: null,
    value: 0.108,
    unit: 'RATE',
    text: '전체 기간 수익률은 {{P.RETURN}}예요.',
  },
  {
    id: 'P.MDD',
    kind: 'MAX_DRAWDOWN',
    asset: null,
    value: -0.15,
    unit: 'RATE',
    text: '기간 중 최대 낙폭은 {{P.MDD}}예요.',
  },
  {
    id: 'P.TOP_NEG',
    kind: 'TOP_NEGATIVE',
    asset: 'BOND',
    value: -0.015,
    unit: 'RATE_POINT',
    text: '전체 수익률을 가장 크게 끌어내린 자산은 채권이에요({{P.TOP_NEG}}).',
  },
  {
    id: 'P.ASSET.STOCK.END_WEIGHT',
    kind: 'ASSET_END_WEIGHT',
    asset: 'STOCK',
    value: 0.64981949,
    unit: 'WEIGHT',
    text: '주식의 마지막 비중은 {{P.ASSET.STOCK.END_WEIGHT}}였어요.',
  },
];

function renderText(text: string) {
  const { container } = render(<p>{renderWithFacts(text, facts)}</p>);
  return container.firstElementChild!;
}

describe('formatFactValue', () => {
  it('RATE는 부호 있는 %, RATE_POINT는 부호 있는 %p, WEIGHT는 부호 없는 %로 표시한다', () => {
    expect(formatFactValue({ value: 0.108, unit: 'RATE' })).toBe('+10.8%');
    expect(formatFactValue({ value: -0.15, unit: 'RATE' })).toBe('−15.0%');
    expect(formatFactValue({ value: 0.12, unit: 'RATE_POINT' })).toBe(
      '+12.0%p',
    );
    expect(formatFactValue({ value: -0.015, unit: 'RATE_POINT' })).toBe(
      '−1.5%p',
    );
    expect(formatFactValue({ value: 0.64981949, unit: 'WEIGHT' })).toBe(
      '65.0%',
    );
    expect(formatFactValue({ value: 0, unit: 'RATE' })).toBe('0.0%');
  });

  it('숫자가 아닌 값은 "—"로 표시한다', () => {
    expect(formatFactValue({ value: Number.NaN, unit: 'RATE' })).toBe('—');
    expect(
      formatFactValue({ value: null as unknown as number, unit: 'WEIGHT' }),
    ).toBe('—');
  });
});

describe('renderWithFacts', () => {
  it('자리표시자를 사실 값으로 바꾸고 부호에 맞는 색을 입힌다', () => {
    const element = renderText(
      '수익률은 {{P.RETURN}}, 최대 낙폭은 {{ P.MDD }}예요.',
    );

    expect(element.textContent).toBe(
      '수익률은 +10.8%, 최대 낙폭은 −15.0%예요.',
    );
    const [gain, drawdown] = Array.from(element.querySelectorAll('span'));
    expect(gain?.className).toContain('text-error-text');
    expect(drawdown?.className).toContain('text-primary-hover');
  });

  it('기여는 %p, 비중은 방향 없는 색으로 표시한다', () => {
    expect(renderText(facts[2]!.text).textContent).toBe(
      '전체 수익률을 가장 크게 끌어내린 자산은 채권이에요(−1.5%p).',
    );
    const weight = renderText(facts[3]!.text);
    expect(weight.textContent).toBe('주식의 마지막 비중은 65.0%였어요.');
    expect(weight.querySelector('span')?.className).toContain('text-text-1');
  });

  it('모르는 사실 ID는 "—"로 둔다', () => {
    expect(
      renderText('주식의 기여도는 {{P.ASSET.STOCK.CONTRIB}}예요.').textContent,
    ).toBe('주식의 기여도는 —예요.');
  });

  it('서버·AI 문장을 HTML로 해석하지 않고 텍스트로만 그린다', () => {
    const element = renderText(
      '<img src=x onerror="alert(1)"><b>굵게</b>{{P.RETURN}}<script>x</script>',
    );

    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('b')).toBeNull();
    expect(element.querySelector('script')).toBeNull();
    expect(element.textContent).toBe(
      '<img src=x onerror="alert(1)"><b>굵게</b>+10.8%<script>x</script>',
    );
  });

  it('빈 문장은 그리지 않는다', () => {
    expect(renderWithFacts(null, facts)).toEqual([]);
    expect(renderWithFacts('', facts)).toEqual([]);
  });
});
