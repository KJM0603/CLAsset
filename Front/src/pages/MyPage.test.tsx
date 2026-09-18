// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ApiError } from '@/api/client';
import {
  deleteArchivePortfolio,
  getArchiveList,
} from '@/features/rehearsal/api';
import type { ArchivePortfolioSummary } from '@/features/rehearsal/types';
import MyPage from './MyPage';

vi.mock('@/features/rehearsal/api');

const portfolios: ArchivePortfolioSummary[] = [
  {
    portfolioId: 11,
    title: '안정형 전략',
    startDate: '2020-01-01',
    endDate: '2025-01-01',
    totalAmount: 10_000_000,
    assetRatios: [
      { type: 'STOCK', ratio: 0.4 },
      { type: 'BOND', ratio: 0.3 },
      { type: 'GOLD', ratio: 0.2 },
      { type: 'CASH', ratio: 0.1 },
    ],
    returnRate: 0.32,
    maxDrawdown: -0.186,
  },
  {
    portfolioId: 12,
    title: '금 늘린 방어형',
    startDate: '2020-01-02',
    endDate: '2025-12-31',
    totalAmount: 5_000_000,
    assetRatios: [
      { type: 'STOCK', ratio: 0.3 },
      { type: 'BOND', ratio: 0.4 },
      { type: 'GOLD', ratio: 0.1 },
      { type: 'CASH', ratio: 0.2 },
    ],
    returnRate: 0.451,
    maxDrawdown: -0.124,
  },
];

beforeEach(() => {
  vi.mocked(getArchiveList).mockResolvedValue({ portfolios });
  vi.mocked(deleteArchivePortfolio).mockResolvedValue({
    portfolioId: 11,
    isSaved: false,
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function setup() {
  render(
    <MemoryRouter initialEntries={['/mypage']}>
      <Routes>
        <Route path="/mypage" element={<MyPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const titles = () =>
  screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

const openDeleteDialog = async () => {
  await userEvent.click(
    screen.getByRole('button', { name: '안정형 전략 삭제' }),
  );
  return screen.getByRole('dialog', { name: '이 전략을 삭제할까요' });
};

describe('MyPage', () => {
  it('저장한 전략 목록을 요약 정보와 함께 보여준다', async () => {
    setup();
    expect(screen.getByRole('status').textContent).toContain(
      '보관함을 불러오고 있어요.',
    );
    expect(
      await screen.findByRole('heading', { name: '저장한 전략 2개' }),
    ).toBeTruthy();
    expect(titles()).toEqual(['안정형 전략', '금 늘린 방어형']);
    expect(
      screen.getByText(
        '분석 기간 2020.01.01 – 2025.01.01 · 초기 투자금 1,000만원',
      ),
    ).toBeTruthy();
    // 자산별 비중은 색 점과 함께 자산 이름·숫자로 나뉘어 있다.
    const firstCard = screen
      .getAllByRole('heading', { level: 3 })[0]!
      .closest('div[class*="rounded-card"]') as HTMLElement;
    for (const [asset, ratio] of [
      ['주식', '40'],
      ['채권', '30'],
      ['금', '20'],
      ['현금', '10'],
    ]) {
      const term = within(firstCard).getByText(asset!);
      expect(term.nextElementSibling?.textContent).toBe(ratio);
    }
    expect(screen.getByText('+32.0%')).toBeTruthy();
    expect(screen.getByText('−18.6%')).toBeTruthy();
    expect(
      screen
        .getAllByRole('link', { name: '열어 보기' })[0]
        ?.getAttribute('href'),
    ).toBe('/rehearsal/result/11');
  });

  it('전략이 세 개를 넘으면 쪽으로 나눠 보여준다', async () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      ...portfolios[0]!,
      portfolioId: 100 + index,
      title: `전략 ${index + 1}`,
    }));
    vi.mocked(getArchiveList).mockResolvedValue({ portfolios: many });
    setup();

    await screen.findByRole('heading', { name: '저장한 전략 7개' });
    expect(titles()).toEqual(['전략 1', '전략 2', '전략 3']);
    const pages = screen.getByRole('navigation', { name: '보관함 쪽 이동' });
    expect(
      within(pages)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['1', '2', '3']);

    await userEvent.click(within(pages).getByRole('button', { name: '3' }));
    expect(titles()).toEqual(['전략 7']);
  });

  it('쪽이 열 개를 넘으면 가운데를 줄임표로 접는다', async () => {
    const many = Array.from({ length: 40 }, (_, index) => ({
      ...portfolios[0]!,
      portfolioId: 200 + index,
      title: `전략 ${index + 1}`,
    }));
    vi.mocked(getArchiveList).mockResolvedValue({ portfolios: many });
    setup();

    // 40개 → 14쪽. 첫 쪽에서는 1·2와 마지막 쪽만 남는다.
    await screen.findByRole('heading', { name: '저장한 전략 40개' });
    const pages = screen.getByRole('navigation', { name: '보관함 쪽 이동' });
    expect(
      within(pages)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['1', '2', '14']);
    expect(pages.textContent).toContain('…');

    await userEvent.click(within(pages).getByRole('button', { name: '14' }));
    expect(titles()).toEqual(['전략 40']);
    expect(
      within(screen.getByRole('navigation', { name: '보관함 쪽 이동' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['1', '13', '14']);
  });

  it('누적 수익률순 정렬을 켜면 순서가 바뀐다', async () => {
    setup();
    await screen.findByRole('heading', { name: '저장한 전략 2개' });
    const button = screen.getByRole('button', { name: '누적 수익률순' });
    await userEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual(['금 늘린 방어형', '안정형 전략']);
  });

  it('저장한 전략이 없으면 빈 상태와 설정 이동 링크를 보여준다', async () => {
    vi.mocked(getArchiveList).mockResolvedValue({ portfolios: [] });
    setup();
    expect(
      await screen.findByRole('heading', { name: '저장한 전략이 아직 없어요' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: '전략 설정하러 가기' })
        .getAttribute('href'),
    ).toBe('/rehearsal');
  });

  it('조회에 실패하면 오류를 보여주고 다시 불러올 수 있다', async () => {
    vi.mocked(getArchiveList)
      .mockRejectedValueOnce(
        new ApiError({
          status: 500,
          code: 'INTERNAL_SERVER_ERROR',
          message: '서버 오류가 발생했습니다.',
        }),
      )
      .mockResolvedValueOnce({ portfolios });
    setup();
    expect((await screen.findByRole('alert')).textContent).toContain(
      '서버 오류가 발생했습니다.',
    );
    await userEvent.click(
      screen.getByRole('button', { name: '다시 불러오기' }),
    );
    expect(
      await screen.findByRole('heading', { name: '저장한 전략 2개' }),
    ).toBeTruthy();
    expect(getArchiveList).toHaveBeenCalledTimes(2);
  });

  it('삭제를 확인하면 API를 호출하고 목록에서 제거한다', async () => {
    setup();
    await screen.findByRole('heading', { name: '저장한 전략 2개' });
    const dialog = await openDeleteDialog();
    expect(dialog.textContent).toContain(
      '안정형 전략 전략을 보관함에서 지워요.',
    );
    await userEvent.click(screen.getByRole('button', { name: '삭제하기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(deleteArchivePortfolio).toHaveBeenCalledWith(11);
    expect(titles()).toEqual(['금 늘린 방어형']);
    expect(
      screen.getByRole('heading', { name: '저장한 전략 1개' }),
    ).toBeTruthy();
  });

  it('취소하면 아무것도 지우지 않는다', async () => {
    setup();
    await screen.findByRole('heading', { name: '저장한 전략 2개' });
    await openDeleteDialog();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await openDeleteDialog();
    await userEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(deleteArchivePortfolio).not.toHaveBeenCalled();
    expect(titles()).toHaveLength(2);
  });

  it('이미 제외된 409는 실패가 아니라 목록 제거로 처리한다', async () => {
    vi.mocked(deleteArchivePortfolio).mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'PORTFOLIO_NOT_SAVED',
        message: '이미 보관함에서 제외된 포트폴리오입니다.',
      }),
    );
    vi.mocked(getArchiveList).mockResolvedValue({
      portfolios: [portfolios[0]!],
    });
    setup();
    await screen.findByRole('heading', { name: '저장한 전략 1개' });
    await openDeleteDialog();
    await userEvent.click(screen.getByRole('button', { name: '삭제하기' }));
    expect(
      await screen.findByRole('heading', { name: '저장한 전략이 아직 없어요' }),
    ).toBeTruthy();
  });

  it('삭제에 실패하면 팝업 안에 오류를 보여주고 목록은 유지한다', async () => {
    vi.mocked(deleteArchivePortfolio).mockRejectedValue(
      new ApiError({
        status: 403,
        code: 'PORTFOLIO_ACCESS_DENIED',
        message: '해당 포트폴리오에 접근할 수 없습니다.',
      }),
    );
    setup();
    await screen.findByRole('heading', { name: '저장한 전략 2개' });
    await openDeleteDialog();
    await userEvent.click(screen.getByRole('button', { name: '삭제하기' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      '해당 포트폴리오에 접근할 수 없습니다.',
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(titles()).toHaveLength(2);
  });
});
