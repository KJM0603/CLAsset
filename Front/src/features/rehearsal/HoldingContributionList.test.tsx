// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HoldingContributionList from './HoldingContributionList';
import { hasHoldingBreakdown } from './holdingBreakdown';
import type { HoldingContribution } from './types';

/** 담은 순서: ETF(기여 +) → 단일종목(기여 −). */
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

it('상승 구간은 기여가 큰 순서, 하락 구간은 가장 크게 끌어내린 순서다', () => {
  render(<HoldingContributionList holdings={holdings} direction="up" />);
  let rows = screen.getAllByRole('listitem');
  expect(rows[0]?.textContent).toContain('KODEX 200');
  expect(rows[1]?.textContent).toContain('삼성전자');
  cleanup();

  render(<HoldingContributionList holdings={holdings} direction="down" />);
  rows = screen.getAllByRole('listitem');
  expect(rows[0]?.textContent).toContain('삼성전자');
  expect(rows[1]?.textContent).toContain('KODEX 200');
});

it('처음 보이는 것은 영향이 큰 종목이고, 기여가 같으면 담은 순서를 지킨다', () => {
  const contributions = [0.01, 0.05, 0.01, 0.03, 0.01, 0.04, 0.02];
  const mixed: HoldingContribution[] = contributions.map((contribution, i) => ({
    type: 'STOCK',
    code: String(i).padStart(6, '0'),
    name: `종목${i}`,
    ratio: 0.1,
    returnRate: contribution * 10,
    contribution,
  }));
  render(<HoldingContributionList holdings={mixed} direction="up" />);
  expect(
    screen
      .getAllByRole('listitem')
      .map((row) => row.textContent?.match(/종목\d/)?.[0]),
  ).toEqual(['종목1', '종목5', '종목3', '종목6', '종목0']);
});

it('종목마다 유형·비중·수익률·기여를, 끝에 기여 합계를 보여 준다', () => {
  render(<HoldingContributionList holdings={holdings} direction="up" />);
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
  render(
    <HoldingContributionList holdings={many} direction="up" visibleCount={5} />,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(
    screen.getByText('종목 기여 합계 = 주식 자산군 기여').parentElement
      ?.textContent,
  ).toContain('+12.0%p');

  await userEvent.click(screen.getByRole('button', { name: '전체 보기' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(12);
  expect(screen.getAllByRole('listitem')[11]?.textContent).toContain('종목11');

  await userEvent.click(screen.getByRole('button', { name: '접기' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
});

it('기준 개수 이하면 펼치기 버튼이 없다', () => {
  render(<HoldingContributionList holdings={holdings} direction="up" />);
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
  render(<HoldingContributionList holdings={many} direction="up" />);
  const button = screen.getByRole('button', { name: '전체 보기' });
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
