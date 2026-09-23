// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import HoldingContributionList, {
  hasHoldingBreakdown,
} from './HoldingContributionList';
import type { HoldingContribution } from './types';

/** 담은 순서: ETF → 단일종목. 기여 크기 순서(B가 가장 큼)와 다르다. */
const holdings: HoldingContribution[] = [
  {
    type: 'ETF',
    code: '069500',
    name: 'KODEX 200',
    ratio: 0.2,
    returnRate: 0.1,
    contribution: 0.02,
  },
  {
    type: 'STOCK',
    code: '005930',
    name: '삼성전자',
    ratio: 0.2,
    returnRate: -0.25,
    contribution: -0.05,
  },
];

afterEach(cleanup);

it('담은 순서를 지키고 기여 순으로 다시 줄 세우지 않는다', () => {
  render(<HoldingContributionList holdings={holdings} />);
  const rows = screen.getAllByRole('listitem');
  expect(rows[0]?.textContent).toContain('KODEX 200');
  expect(rows[1]?.textContent).toContain('삼성전자');
});

it('종목마다 유형·비중·수익률·기여를, 끝에 기여 합계를 보여 준다', () => {
  render(<HoldingContributionList holdings={holdings} />);
  const [etf, stock] = screen.getAllByRole('listitem');
  expect(etf?.textContent).toContain('ETF');
  expect(etf?.textContent).toContain('비중 20%');
  expect(etf?.textContent).toContain('+10.0%');
  expect(etf?.textContent).toContain('기여 +2.0%p');
  expect(stock?.textContent).toContain('주식');
  expect(stock?.textContent).toContain('−25.0%');
  expect(stock?.textContent).toContain('기여 −5.0%p');
  expect(
    screen.getByText('종목 기여 합계 = 주식 자산군 기여').parentElement
      ?.textContent,
  ).toContain('−3.0%p');
});

it('종목이 둘 이상일 때만 나눠 보여 줄 대상이다', () => {
  expect(hasHoldingBreakdown(undefined)).toBe(false);
  expect(hasHoldingBreakdown([])).toBe(false);
  expect(hasHoldingBreakdown(holdings.slice(0, 1))).toBe(false);
  expect(hasHoldingBreakdown(holdings)).toBe(true);
});
