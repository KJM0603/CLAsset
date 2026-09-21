// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  calculateChapter2Allocation,
  completeChapter,
  getChapter2Situations,
  getLearningStatus,
} from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';
import type { Chapter2Allocation } from '@/features/learning/chapter2Draft';
import { writeChapter2Draft } from '@/features/learning/chapter2Draft';
import { readClearedSituations } from '@/features/learning/chapter2Stage';
import type {
  Chapter2AssetType,
  Chapter2Plan,
  Chapter2PracticeResult,
  Chapter2Situation,
} from '@/features/learning/types';
import Chapter2ComparePage from './Chapter2ComparePage';

vi.mock('@/features/learning/api');

const situations: Chapter2Situation[] = [
  {
    stage: 1,
    code: 'RATE_UP',
    title: '금리가 오른 시장',
    conditions: ['시장금리가 이전보다 높은 수준에 있습니다'],
    influencePaths: [
      { condition: '높은 시장금리', path: '예적금 및 채권 수요 자금 증가' },
    ],
  },
  {
    stage: 2,
    code: 'SLOWDOWN',
    title: '경기가 식는 시장',
    conditions: ['기업 이익 전망이 나빠지고 있습니다'],
    influencePaths: [{ condition: '이익 전망 악화', path: '주식 평가에 부담' }],
  },
];

// 서버 반응표와 같은 모양의 고정 값. 프론트는 계산하지 않고 이 응답을 그대로 읽는다.
const reactions: Record<
  Chapter2AssetType,
  { returnRate: number; maxDrawdown: number; chainId: number; chain: string }
> = {
  STOCK: {
    returnRate: -0.08,
    maxDrawdown: -0.15,
    chainId: 4,
    chain: '높은 차입비용과 미래이익 평가 하락으로 주식 평가에 부담',
  },
  BOND: {
    returnRate: -0.02,
    maxDrawdown: -0.04,
    chainId: 3,
    chain: '새 채권의 이자가 높아져 기존 고정금리 채권 가격은 하락',
  },
  GOLD: {
    returnRate: -0.01,
    maxDrawdown: -0.06,
    chainId: 5,
    chain: '이자 없는 금의 보유 기회비용이 커져 수요 압력 감소 가능',
  },
  CASH: {
    returnRate: 0.03,
    maxDrawdown: 0,
    chainId: 1,
    chain: '예적금·현금성 자산의 이자 수익 증가',
  },
};

const allocation: Chapter2Allocation = {
  stock: 35,
  bond: 35,
  gold: 10,
  cash: 20,
};
const reasons = ['한 자산에 대한 집중을 줄이려 했다'];

function plan(
  comparisonType: Chapter2Plan['comparisonType'],
  name: string,
  mix: Chapter2Allocation,
): Chapter2Plan {
  const keys = {
    STOCK: 'stock',
    BOND: 'bond',
    GOLD: 'gold',
    CASH: 'cash',
  } as const;
  const assets = (['STOCK', 'BOND', 'GOLD', 'CASH'] as const).map((type) => {
    const reaction = reactions[type];
    const ratio = mix[keys[type]] / 100;
    return {
      type,
      ratio,
      returnRate: reaction.returnRate,
      contribution: Number((ratio * reaction.returnRate).toFixed(8)),
      maxDrawdown: reaction.maxDrawdown,
      drawdownContribution: Number((ratio * reaction.maxDrawdown).toFixed(8)),
      chainId: reaction.chainId,
      chain: reaction.chain,
    };
  });
  const returnRate = Number(
    assets.reduce((sum, asset) => sum + asset.contribution, 0).toFixed(8),
  );
  const maxDrawdown = Number(
    assets
      .reduce((sum, asset) => sum + asset.drawdownContribution, 0)
      .toFixed(8),
  );
  const best = assets.filter((asset) => asset.contribution > 0)[0];
  const worst = [...assets]
    .filter((asset) => asset.contribution < 0)
    .sort((a, b) => a.contribution - b.contribution)[0];
  return {
    comparisonType,
    name,
    allocation: mix,
    endValue: Number((100 * (1 + returnRate)).toFixed(2)),
    returnRate,
    maxDrawdown,
    assets,
    topContribution: best
      ? {
          type: best.type,
          contribution: best.contribution,
          chainId: best.chainId,
        }
      : null,
    worstContribution: worst
      ? {
          type: worst.type,
          contribution: worst.contribution,
          chainId: worst.chainId,
        }
      : null,
  };
}

function result(situation: Chapter2Situation): Chapter2PracticeResult {
  return {
    situation,
    modelVersion: 'chapter2-concept.v3',
    baseValue: 100,
    plans: [
      plan('MINE', '내 배분', allocation),
      plan('CONSERVATIVE', '안정추구형', {
        stock: 10,
        bond: 50,
        gold: 10,
        cash: 30,
      }),
      plan('MODERATE', '위험중립형', {
        stock: 30,
        bond: 40,
        gold: 10,
        cash: 20,
      }),
      plan('GROWTH', '적극투자형', {
        stock: 50,
        bond: 30,
        gold: 10,
        cash: 10,
      }),
      plan('AGGRESSIVE', '공격투자형', {
        stock: 70,
        bond: 20,
        gold: 5,
        cash: 5,
      }),
    ],
  };
}

beforeEach(() => {
  localStorage.setItem(
    'classet.auth',
    JSON.stringify({ userId: 7, nickname: '지은', accessToken: 'token' }),
  );
  vi.stubGlobal('scrollTo', vi.fn());
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 2,
    completed: true,
  });
  vi.mocked(getChapter2Situations).mockResolvedValue(situations);
  vi.mocked(calculateChapter2Allocation).mockResolvedValue(
    result(situations[0]),
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

/** 배분 화면 대역. 어느 상황으로 돌아갔는지 주소의 상황 코드로 확인한다. */
function AllocationScreen() {
  const { situationCode } = useParams();
  return (
    <p>
      배분 설정 화면
      {situationCode && <output aria-label="열린 상황">{situationCode}</output>}
    </p>
  );
}

function setup(state?: unknown) {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/learning/chapters/2/compare', state }]}
    >
      <AuthProvider>
        <LearningStatusProvider>
          <Routes>
            <Route
              path="/learning/chapters/2/compare"
              element={<Chapter2ComparePage />}
            />
            <Route
              path="/learning/chapters/2/:situationCode?"
              element={<AllocationScreen />}
            />
            <Route
              path="/learning/chapters/3"
              element={<p>Chapter 3 화면</p>}
            />
            <Route path="/home" element={<p>홈 화면</p>} />
          </Routes>
        </LearningStatusProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Chapter 2 배분 비교 결과', () => {
  it('상황 코드와 비중을 보내고 받은 결과로 다섯 배분을 그린다', async () => {
    setup({ situation: 'RATE_UP', allocation, reasons });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: '내 배분과 투자성향 네 유형을 나란히 읽어볼게요',
      }),
    ).toBeTruthy();
    expect(
      await screen.findByText('상황 1 / 2 · 금리가 오른 시장'),
    ).toBeTruthy();
    expect(calculateChapter2Allocation).toHaveBeenCalledWith(
      { situation: 'RATE_UP', allocation },
      expect.anything(),
    );
    expect(
      screen.getAllByText('주식 35 · 채권 35 · 금 10 · 현금 20'),
    ).not.toHaveLength(0);
    expect(screen.getByText(`선택 이유 · ${reasons[0]}`)).toBeTruthy();
    expect(screen.getAllByText('100원 → 97.00원')).not.toHaveLength(0);
    expect(screen.getAllByText('−3.0%')).not.toHaveLength(0);
    // 한 화면에는 두 배분만 둔다. 왼쪽은 내 배분 고정, 오른쪽은 고른 유형이다.
    expect(screen.getByRole('article', { name: '내 배분' })).toBeTruthy();
    expect(screen.getByRole('article', { name: '안정추구형' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: '적극투자형' })).toBeNull();
    expect(
      screen.getAllByText('주식 10 · 채권 50 · 금 10 · 현금 30'),
    ).not.toHaveLength(0);

    const picker = screen.getByLabelText('비교할 배분 유형');
    expect(
      [...picker.querySelectorAll('option')].map(
        (option) => option.textContent,
      ),
    ).toEqual(['안정추구형', '위험중립형', '적극투자형', '공격투자형']);

    fireEvent.change(picker, { target: { value: 'AGGRESSIVE' } });
    expect(screen.getByRole('article', { name: '공격투자형' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: '안정추구형' })).toBeNull();
    expect(
      screen.getAllByText('주식 70 · 채권 20 · 금 5 · 현금 5'),
    ).not.toHaveLength(0);
  });

  it('장 이동 줄은 해금된 장만 눌러서 이어볼 수 있다', async () => {
    setup({ situation: 'RATE_UP', allocation, reasons });
    await screen.findByText('상황 1 / 2 · 금리가 오른 시장');

    const steps = screen.getByRole('list', { name: '학습 단계' });
    expect(
      within(steps)
        .getByRole('link', { name: '✓ Chapter 1' })
        .getAttribute('href'),
    ).toBe('/learning/chapters/1');
    expect(
      within(steps)
        .getByRole('link', { name: 'Chapter 2' })
        .getAttribute('href'),
    ).toBe('/learning/chapters/2');
    // Chapter 3은 아직 잠겨 있어 눌러도 홈으로 돌아가므로 링크로 두지 않는다.
    expect(within(steps).queryByRole('link', { name: 'Chapter 3' })).toBeNull();
    expect(within(steps).getByText('Chapter 3')).toBeTruthy();
  });

  it('새로고침해도 마지막 상황의 임시 저장으로 다시 계산한다', async () => {
    sessionStorage.setItem(
      'classet.learning.chapter2-last-situation.7',
      'RATE_UP',
    );
    writeChapter2Draft(7, 'RATE_UP', {
      allocation,
      selectedReasons: reasons,
      customReasons: [],
    });
    setup();

    expect(
      await screen.findByText('상황 1 / 2 · 금리가 오른 시장'),
    ).toBeTruthy();
    expect(calculateChapter2Allocation).toHaveBeenCalledWith(
      { situation: 'RATE_UP', allocation },
      expect.anything(),
    );
  });

  it('유효한 배분이 없으면 배분 설정 화면으로 돌려보낸다', async () => {
    setup();
    expect(await screen.findByText('배분 설정 화면')).toBeTruthy();
    expect(calculateChapter2Allocation).not.toHaveBeenCalled();
  });

  it('Chapter 2가 잠겨 있으면 홈으로 돌려보낸다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([]));
    setup({ situation: 'RATE_UP', allocation, reasons });
    expect(await screen.findByText('홈 화면')).toBeTruthy();
  });

  it('마지막이 아닌 상황은 클리어만 기록하고 다음 상황으로 보낸다', async () => {
    setup({ situation: 'RATE_UP', allocation, reasons });

    fireEvent.click(
      await screen.findByRole('button', {
        name: '이 상황 마치고 다음 상황으로',
      }),
    );
    expect(readClearedSituations(7)).toEqual(['RATE_UP']);
    expect(completeChapter).not.toHaveBeenCalled();
    // 바로 뒤 상황을 주소로 열어 준다. 마친 상황을 다시 푼 뒤에도 같은 흐름이다.
    expect(screen.getByLabelText('열린 상황').textContent).toBe('SLOWDOWN');
  });

  /*
   * 상황 이동 드롭다운과 주소로 순서를 건너뛸 수 있다. 앞 상황을 건너뛴 채 마지막 상황만
   * 마쳐도 수료로 쳐 주면 Chapter 3이 열려 버린다.
   */
  it('앞 상황을 건너뛰고 마지막 상황만 마치면 수료하지 않는다', async () => {
    vi.mocked(calculateChapter2Allocation).mockResolvedValue(
      result(situations[1]),
    );
    setup({ situation: 'SLOWDOWN', allocation, reasons });

    // 수료 버튼이 아니라 다음 상황으로 넘기는 버튼이어야 한다.
    expect(
      screen.queryByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    ).toBeNull();
    fireEvent.click(
      await screen.findByRole('button', {
        name: '이 상황 마치고 다음 상황으로',
      }),
    );

    expect(completeChapter).not.toHaveBeenCalled();
    expect(readClearedSituations(7)).toEqual(['SLOWDOWN']);
    // 뒤에 상황이 없으니 코드 없는 주소로 보내 아직 마치지 않은 첫 상황을 열어 준다.
    expect(screen.getByText('배분 설정 화면')).toBeTruthy();
    expect(screen.queryByLabelText('열린 상황')).toBeNull();
  });

  it('배분 다시 설정하기는 지금 본 상황으로 돌아간다', async () => {
    setup({ situation: 'RATE_UP', allocation, reasons });

    const links = await screen.findAllByRole('link', {
      name: '배분 다시 설정하기',
    });
    expect(links[0].getAttribute('href')).toBe('/learning/chapters/2/RATE_UP');
  });

  it('마지막 상황을 마치면 일개미 팝업을 띄우고 Chapter 3을 연다', async () => {
    localStorage.setItem(
      'classet.learning.chapter2-cleared.7',
      JSON.stringify(['RATE_UP']),
    );
    vi.mocked(calculateChapter2Allocation).mockResolvedValue(
      result(situations[1]),
    );
    setup({ situation: 'SLOWDOWN', allocation, reasons });

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Chapter 2 수료하고 Chapter 3 열기',
      }),
    );
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /일개미가 되었습니다/ }),
    ).toBeTruthy();
    expect(readClearedSituations(7)).toEqual(['RATE_UP', 'SLOWDOWN']);
    expect(completeChapter).toHaveBeenCalledWith(2);
    expect(screen.getByText('2 / 2개')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Chapter 3 시작하기' }));
    expect(screen.getByText('Chapter 3 화면')).toBeTruthy();
  });

  it('이미 수료한 뒤 다시 풀면 팝업 없이 Chapter 3으로만 보낸다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
    vi.mocked(calculateChapter2Allocation).mockResolvedValue(
      result(situations[1]),
    );
    setup({ situation: 'SLOWDOWN', allocation, reasons });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Chapter 3 열기' }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(completeChapter).not.toHaveBeenCalled();
    expect(screen.getByText('Chapter 3 화면')).toBeTruthy();
  });

  it('주식 100%면 플러스 기여를 없음으로 보여주고 0원 자산의 기여는 0이다', async () => {
    const allStock = { stock: 100, bond: 0, gold: 0, cash: 0 };
    const base = result(situations[0]);
    vi.mocked(calculateChapter2Allocation).mockResolvedValue({
      ...base,
      plans: [plan('MINE', '내 배분', allStock), ...base.plans.slice(1)],
    });
    setup({ situation: 'RATE_UP', allocation: allStock, reasons });

    const mineCard = await screen.findByRole('article', { name: '내 배분' });
    expect(within(mineCard).getByText('없음')).toBeTruthy();
    // 현금 수익률 +3%는 표에 그대로 보이지만 비중이 0이라 기여는 0이다.
    const cashRow = within(mineCard).getByRole('row', { name: /현금/ });
    expect(within(cashRow).getByText('+3.0%')).toBeTruthy();
    expect(within(cashRow).getByText('0.00%p')).toBeTruthy();
  });

  it('계산에 실패하면 다시 계산할 수 있다', async () => {
    vi.mocked(calculateChapter2Allocation)
      .mockRejectedValueOnce(new Error('서버에 연결할 수 없습니다.'))
      .mockResolvedValueOnce(result(situations[0]));
    setup({ situation: 'RATE_UP', allocation, reasons });

    expect(await screen.findByText('배분 결과 계산 실패')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 계산' }));
    expect(
      await screen.findByText('상황 1 / 2 · 금리가 오른 시장'),
    ).toBeTruthy();
  });
});
