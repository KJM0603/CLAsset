// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import Chapter2AllocationPage from './Chapter2AllocationPage';
import { AuthProvider } from '@/features/auth/AuthProvider';
import {
  getChapter2Situations,
  getLearningStatus,
} from '@/features/learning/api';
import { LearningStatusProvider } from '@/features/learning/LearningStatusProvider';
import { learningStatusOf } from '@/mocks/handlers/learning';
import { writeChapter2Draft } from '@/features/learning/chapter2Draft';
import type { Chapter2Situation } from '@/features/learning/types';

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

beforeEach(() => {
  window.localStorage.setItem(
    'classet.auth',
    JSON.stringify({
      userId: 1,
      nickname: '테스트 사용자',
      accessToken: 'test-token',
    }),
  );
  window.sessionStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  // 해금 판단은 서버 학습 상태를 따른다. Chapter 1 수료 = Chapter 2 해금.
  vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1]));
  vi.mocked(getChapter2Situations).mockResolvedValue(situations);
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function Destination() {
  const location = useLocation();
  return (
    <output aria-label="넘긴 상태">{JSON.stringify(location.state)}</output>
  );
}

function setup(path = '/learning/chapters/2') {
  return render(
    <AuthProvider>
      <LearningStatusProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/learning/chapters/2/:situationCode?"
              element={<Chapter2AllocationPage />}
            />
            <Route
              path="/learning/chapters/2/compare"
              element={<Destination />}
            />
          </Routes>
        </MemoryRouter>
      </LearningStatusProvider>
    </AuthProvider>,
  );
}

describe('Chapter 2 자산 배분', () => {
  it('상황을 받아 조건과 영향 경로를 그리고, 합계와 이유를 검증해 상황 코드까지 넘긴다', async () => {
    setup();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: '전체 돈 100원을 각 자산에 나눠보세요',
      }),
    ).toBeTruthy();
    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    expect(
      screen.getByText('시장금리가 이전보다 높은 수준에 있습니다'),
    ).toBeTruthy();
    expect(
      screen.getAllByText('예적금 및 채권 수요 자금 증가'),
    ).not.toHaveLength(0);
    expect(screen.getByText('학습 상황 1 / 2')).toBeTruthy();

    // 실습은 네 자산 모두 0%에서 시작한다.
    const next = screen.getByRole('button', { name: '배분 결과 확인하기' });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('100% 부족')).toBeTruthy();
    for (const label of ['주식', '채권', '금', '현금']) {
      expect(
        (screen.getByLabelText(`${label} 비중`) as HTMLInputElement).value,
      ).toBe('0');
    }

    fireEvent.change(screen.getByLabelText('주식 비중 숫자 입력'), {
      target: { value: '120' },
    });
    expect(
      (screen.getByLabelText('주식 비중 숫자 입력') as HTMLInputElement).value,
    ).toBe('100');

    fireEvent.change(screen.getByLabelText('주식 비중'), {
      target: { value: '30' },
    });
    expect(screen.getByText('70% 부족')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('주식 비중'), {
      target: { value: '40' },
    });
    fireEvent.change(screen.getByLabelText('채권 비중'), {
      target: { value: '30' },
    });
    fireEvent.change(screen.getByLabelText('금 비중'), {
      target: { value: '10' },
    });
    fireEvent.change(screen.getByLabelText('현금 비중'), {
      target: { value: '20' },
    });
    expect(screen.getByText('설정 완료')).toBeTruthy();
    // 이유도 고른 것 없이 시작하므로 합계를 맞춰도 아직 넘어갈 수 없다.
    expect(screen.getByText('이유를 하나 이상 선택해 주세요.')).toBeTruthy();
    expect(
      screen.getByText('이유를 하나 이상 선택하면 결과를 확인할 수 있어요'),
    ).toBeTruthy();
    expect((next as HTMLButtonElement).disabled).toBe(true);
    for (const reason of [
      '이자와 상환 약속이 있는 자산을 함께 담았다',
      '한 자산에 대한 집중을 줄이려 했다',
    ]) {
      expect(
        screen
          .getByRole('button', { name: reason })
          .getAttribute('aria-pressed'),
      ).toBe('false');
    }

    fireEvent.click(screen.getByRole('button', { name: '+ 직접 입력' }));
    fireEvent.change(screen.getByLabelText('배분 이유 직접 입력'), {
      target: { value: '  변동성을 나누고 싶다  ' },
    });
    fireEvent.keyDown(screen.getByLabelText('배분 이유 직접 입력'), {
      key: 'Enter',
    });
    expect((next as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(next);
    const state = screen.getByLabelText('넘긴 상태').textContent ?? '';
    expect(JSON.parse(state)).toEqual({
      situation: 'RATE_UP',
      allocation: { stock: 40, bond: 30, gold: 10, cash: 20 },
      reasons: ['변동성을 나누고 싶다'],
    });
  });

  it('마친 상황은 건너뛰고 다음 상황의 임시 저장을 되살린다', async () => {
    window.localStorage.setItem(
      'classet.learning.chapter2-cleared.1',
      JSON.stringify(['RATE_UP']),
    );
    writeChapter2Draft(1, 'SLOWDOWN', {
      allocation: { stock: 10, bond: 50, gold: 20, cash: 20 },
      selectedReasons: ['바로 사용할 수 있는 현금성 몫을 남겼다'],
      customReasons: [],
    });
    setup();

    expect(
      await screen.findByRole('heading', { name: '경기가 식는 시장' }),
    ).toBeTruthy();
    expect(screen.getByText('학습 상황 2 / 2')).toBeTruthy();
    // 상황을 정한 뒤 임시 저장을 읽어 반영하므로 한 번 더 그려진다.
    await waitFor(() =>
      expect(
        (screen.getByLabelText('채권 비중') as HTMLInputElement).value,
      ).toBe('50'),
    );
  });

  it('마친 상황도 주소로 열어 다시 풀 수 있고, 이전 버튼은 앞 상황으로 간다', async () => {
    window.localStorage.setItem(
      'classet.learning.chapter2-cleared.1',
      JSON.stringify(['RATE_UP', 'SLOWDOWN']),
    );
    setup('/learning/chapters/2/RATE_UP');

    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    expect(screen.getByText('마친 상황 · 다시 풀기')).toBeTruthy();
    // 첫 상황이라 이전은 Chapter 1 마지막 화면으로 간다.
    expect(
      screen.getByRole('link', { name: /이전 학습/ }).getAttribute('href'),
    ).toBe('/learning/chapters/1/C1-31');
    cleanup();

    // 둘째 상황부터는 이전 버튼이 바로 앞 상황으로 간다.
    setup('/learning/chapters/2/SLOWDOWN');
    expect(
      await screen.findByRole('heading', { name: '경기가 식는 시장' }),
    ).toBeTruthy();
    expect(screen.getByText('학습 상황 2 / 2')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: /이전 상황/ }).getAttribute('href'),
    ).toBe('/learning/chapters/2/RATE_UP');
  });

  it('상황 드롭다운은 마친 상황만 고를 수 있고 그 상황으로 되돌아간다', async () => {
    window.localStorage.setItem(
      'classet.learning.chapter2-cleared.1',
      JSON.stringify(['RATE_UP']),
    );
    setup();

    expect(
      await screen.findByRole('heading', { name: '경기가 식는 시장' }),
    ).toBeTruthy();
    const picker = screen.getByLabelText('학습 상황 선택') as HTMLSelectElement;
    // 마친 첫 상황과 지금 보는 상황만 목록에 있다.
    expect([...picker.options].map((option) => option.value)).toEqual([
      'RATE_UP',
      'SLOWDOWN',
    ]);
    expect(picker.value).toBe('SLOWDOWN');

    fireEvent.change(picker, { target: { value: 'RATE_UP' } });
    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
  });

  it('마친 상황을 보는 중에도 지금 풀고 있는 상황으로 돌아갈 수 있다', async () => {
    window.localStorage.setItem(
      'classet.learning.chapter2-cleared.1',
      JSON.stringify(['RATE_UP']),
    );
    setup('/learning/chapters/2/RATE_UP');

    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    const picker = screen.getByLabelText('학습 상황 선택') as HTMLSelectElement;
    // 보고 있는 마친 상황과 원래 풀던 상황이 함께 있다.
    expect([...picker.options].map((option) => option.value)).toEqual([
      'RATE_UP',
      'SLOWDOWN',
    ]);

    fireEvent.change(picker, { target: { value: 'SLOWDOWN' } });
    expect(
      await screen.findByRole('heading', { name: '경기가 식는 시장' }),
    ).toBeTruthy();
  });

  it('한 번도 풀지 않은 상황은 드롭다운에 보이지 않는다', async () => {
    setup();

    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    const picker = screen.getByLabelText('학습 상황 선택') as HTMLSelectElement;
    expect([...picker.options].map((option) => option.value)).toEqual([
      'RATE_UP',
    ]);
  });

  it('수료했으면 이 브라우저 기록이 없어도 모든 상황을 고르고 다시 풀기로 표시한다', async () => {
    vi.mocked(getLearningStatus).mockResolvedValue(learningStatusOf([1, 2]));
    setup();

    // 코드 없이 들어오면 여는 상황은 그대로 첫 상황이다.
    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    const picker = screen.getByLabelText('학습 상황 선택') as HTMLSelectElement;
    expect([...picker.options].map((option) => option.value)).toEqual([
      'RATE_UP',
      'SLOWDOWN',
    ]);
    expect(screen.getByText('마친 상황 · 다시 풀기')).toBeTruthy();
  });

  it('목록에 없는 상황 코드는 기본 상황으로 되돌린다', async () => {
    setup('/learning/chapters/2/UNKNOWN');

    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
    expect(screen.getByText('학습 상황 1 / 2')).toBeTruthy();
  });

  it('숫자 칸에 0 뒤로 이어 써도 앞자리 0이 사라진다', async () => {
    setup();
    const input = (await screen.findByLabelText(
      '주식 비중 숫자 입력',
    )) as HTMLInputElement;
    expect(input.value).toBe('0');

    fireEvent.change(input, { target: { value: '0100' } });
    expect(input.value).toBe('100');
    fireEvent.change(input, { target: { value: '010' } });
    expect(input.value).toBe('10');
    // 비우면 0으로 돌아가고, 숫자가 아닌 글자는 버린다.
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('0');
    fireEvent.change(input, { target: { value: '5a' } });
    expect(input.value).toBe('5');
  });

  it('상황 조회에 실패하면 다시 조회할 수 있다', async () => {
    vi.mocked(getChapter2Situations)
      .mockRejectedValueOnce(new Error('서버에 연결할 수 없습니다.'))
      .mockResolvedValueOnce(situations);
    setup();

    expect(await screen.findByText('학습 상황 조회 실패')).toBeTruthy();
    expect(screen.getByText('서버에 연결할 수 없습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 조회' }));
    expect(
      await screen.findByRole('heading', { name: '금리가 오른 시장' }),
    ).toBeTruthy();
  });
});
