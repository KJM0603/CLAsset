// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HoldingContributionList from './HoldingContributionList';
import { hasHoldingBreakdown } from './holdingBreakdown';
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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

it('많이 담으면 앞쪽만 펼치고, 합계는 펼치기 전에도 전체 종목 기준이다', async () => {
  const many: HoldingContribution[] = Array.from({ length: 12 }, (_, i) => ({
    type: 'STOCK',
    code: String(i).padStart(6, '0'),
    name: `종목${i}`,
    ratio: 0.05,
    returnRate: 0.2,
    contribution: 0.01,
  }));
  render(<HoldingContributionList holdings={many} visibleCount={5} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(
    screen.getByText('종목 기여 합계 = 주식 자산군 기여').parentElement
      ?.textContent,
  ).toContain('+12.0%p');

  await userEvent.click(
    screen.getByRole('button', { name: '나머지 7개 더 보기' }),
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(12);
  expect(screen.getAllByRole('listitem')[11]?.textContent).toContain('종목11');

  await userEvent.click(screen.getByRole('button', { name: '접기' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
});

it('기준 개수 이하면 펼치기 버튼이 없다', () => {
  render(<HoldingContributionList holdings={holdings} />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('접으면 버튼을 펼치기 전 화면 위치로 되돌린다', async () => {
  const many: HoldingContribution[] = Array.from({ length: 8 }, (_, i) => ({
    type: 'STOCK',
    code: String(i).padStart(6, '0'),
    name: `종목${i}`,
    ratio: 0.05,
    returnRate: 0.2,
    contribution: 0.01,
  }));
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  render(<HoldingContributionList holdings={many} />);
  const button = screen.getByRole('button', { name: '나머지 3개 더 보기' });
  // 펼칠 때 버튼은 화면 위에서 500px, 접은 직후에는 목록이 줄어 120px로 끌려 올라온다
  const top = vi.spyOn(button, 'getBoundingClientRect');
  top.mockReturnValue({ top: 500 } as DOMRect);
  await userEvent.click(button);
  expect(scrollBy).not.toHaveBeenCalled();

  top.mockReturnValue({ top: 120 } as DOMRect);
  await userEvent.click(screen.getByRole('button', { name: '접기' }));
  expect(scrollBy).toHaveBeenCalledOnce();
  expect(scrollBy).toHaveBeenCalledWith({ top: -380, behavior: 'instant' });
});
