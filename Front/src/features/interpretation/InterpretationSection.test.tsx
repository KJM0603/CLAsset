// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import { textContentIs } from '@/test/textContent';
import { getResultInterpretation } from './api';
import InterpretationSection from './InterpretationSection';
import { useResultInterpretation } from './useResultInterpretation';

vi.mock('./api');

beforeEach(() => {
  vi.mocked(getResultInterpretation).mockResolvedValue(
    mockResultInterpretation,
  );
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function Destination() {
  const location = useLocation();
  return (
    <output aria-label="넘긴 상태">
      {`${location.pathname} ${JSON.stringify(location.state)}`}
    </output>
  );
}

interface HarnessProps {
  initialScopeId?: string | null;
  issues?: ResultIssuesResponse | null;
}

function Harness({
  initialScopeId = null,
  issues = mockResultIssues,
}: HarnessProps) {
  const [scopeId, setScopeId] = useState<string | null>(initialScopeId);
  // 해석은 결과 화면이 한 번 조회해 넘겨 준다.
  const interpretation = useResultInterpretation(1, true);
  return (
    <InterpretationSection
      portfolioId={1}
      selectedScopeId={scopeId}
      onSelectScope={setScopeId}
      interpretation={interpretation}
      onOpenTutor={onOpenTutor}
      issues={issues}
      issuesLoading={false}
      issuesError={null}
      issueDetailState={{ backTo: '/rehearsal/result/1' }}
    />
  );
}

function renderSection(props: HarnessProps = {}) {
  render(
    <MemoryRouter initialEntries={['/rehearsal/result/1']}>
      <Routes>
        <Route
          path="/rehearsal/result/:portfolioId"
          element={<Harness {...props} />}
        />
        <Route path="/learning/chapters/1/:pageId" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
}

const onOpenTutor = vi.fn();

const findLayer = (name: string) => screen.findByRole('region', { name });
const OVERVIEW_QUESTION = '이 전략의 전체 결과는 예상했던 것과 비슷했나요?';
const PAST_RESULT = '과거 결과는 미래를 예측하거나 보장하지 않아요.';

it('접힌 상태에서는 해석 내용을 보여주지 않고, 열면 넘겨받은 해석을 보여준다', async () => {
  renderSection();

  expect(screen.getByRole('region', { name: '결과 해석' })).toBeTruthy();
  expect(screen.queryByRole('group', { name: '해석 범위' })).toBeNull();
  expect(screen.queryByRole('button', { name: '해석 접기' })).toBeNull();

  await userEvent.click(
    screen.getByRole('button', { name: '전체 기간 해석 보기' }),
  );

  expect(await findLayer('계산으로 확인한 사실')).toBeTruthy();
  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
});

it.each([0, 1])(
  '해석 접기(%s번째 버튼)를 누르면 접힌 처음 상태로 돌아가고 다시 여는 버튼으로 포커스를 옮긴다',
  async (index) => {
    renderSection({ initialScopeId: 'I1' });
    await findLayer('계산으로 확인한 사실');

    // 내용이 길어 제목 줄과 맨 아래에 하나씩 둔다.
    const collapse = screen.getAllByRole('button', { name: '해석 접기' });
    expect(collapse).toHaveLength(2);
    await userEvent.click(collapse[index]!);

    expect(
      screen.queryByRole('region', { name: '계산으로 확인한 사실' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '해석 접기' })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: '전체 기간 해석 보기' }),
    );

    // 다시 펴도 받은 해석을 그대로 쓴다.
    await userEvent.click(
      screen.getByRole('button', { name: '전체 기간 해석 보기' }),
    );
    expect(await findLayer('계산으로 확인한 사실')).toBeTruthy();
    expect(getResultInterpretation).toHaveBeenCalledTimes(1);
  },
);

it('핵심 수치를 먼저 크게 보여주고 성찰 질문, 세 층, AI 챗봇 안내, 고정 문구 순서로 둔다', async () => {
  renderSection({ initialScopeId: 'P' });
  const facts = await findLayer('계산으로 확인한 사실');

  const keyFact = screen.getByRole('group', { name: '핵심 수치' });
  expect(keyFact.querySelector('strong')?.textContent).toBe('+10.0%');
  expect(
    within(keyFact).getByText(textContentIs('전체 기간 수익률은 +10.0%예요.')),
  ).toBeTruthy();
  expect(
    screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual([
    OVERVIEW_QUESTION,
    '계산으로 확인한 사실',
    '출처로 확인한 사건',
    '가능한 설명과 한계',
  ]);
  const question = screen.getByRole('heading', { name: OVERVIEW_QUESTION });
  expect(
    keyFact.compareDocumentPosition(question) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // 튜터는 떠 있는 채팅 창에 있고, 섹션에는 그 창을 여는 안내만 둔다.
  const invite = screen.getByRole('button', {
    name: 'AI 챗봇과 같이 읽어 보기',
  });
  expect(
    screen
      .getByRole('region', { name: '가능한 설명과 한계' })
      .compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    invite.compareDocumentPosition(screen.getByText(PAST_RESULT)) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();

  // 전체 기간 사실은 모두 보여주고 반올림 안내를 붙인다.
  expect(within(facts).getAllByRole('listitem')).toHaveLength(
    mockResultInterpretation.overview.facts.length,
  );
  expect(
    within(facts).getByText(
      textContentIs(
        '전체 수익률을 가장 크게 끌어올린 자산은 주식이에요(+9.5%p).',
      ),
    ),
  ).toBeTruthy();
  expect(
    within(facts).getByText(textContentIs('주식의 마지막 비중은 45.0%였어요.')),
  ).toBeTruthy();
  expect(
    within(facts).getByText('반올림 때문에 합이 조금 다를 수 있어요.'),
  ).toBeTruthy();
});

it('개념 카드의 Chapter 1 링크는 학습 진도를 덮어쓰지 않는 상태로 연다', async () => {
  renderSection({ initialScopeId: 'P' });
  const explanation = await findLayer('가능한 설명과 한계');

  // Chapter 1 페이지가 없는 개념은 링크 없이 라벨만 보여준다.
  expect(
    within(explanation).getByText(
      '함께 보면 좋은 학습 · Chapter 2 · 비중과 움직임',
    ),
  ).toBeTruthy();
  expect(
    within(explanation).queryByRole('link', { name: /Chapter 2/ }),
  ).toBeNull();

  const link = within(explanation).getByRole('link', {
    name: 'Chapter 1 · 수익률과 최대 낙폭 함께 읽기 다시 보기',
  });
  expect(link.getAttribute('href')).toBe('/learning/chapters/1/C1-31');
  await userEvent.click(link);

  expect((await screen.findByLabelText('넘긴 상태')).textContent).toBe(
    '/learning/chapters/1/C1-31 {"skipProgressSave":true}',
  );
});

it('설명마다 고른 이유가 된 사실과 한계를 보여준다', async () => {
  renderSection({ initialScopeId: 'P' });
  const explanation = await findLayer('가능한 설명과 한계');

  const [first] = within(explanation).getAllByRole('article');
  expect(
    within(first!).getByRole('heading', {
      name: '수익률과 최대 낙폭은 함께 읽어요',
    }),
  ).toBeTruthy();
  expect(within(first!).getByText('이 설명을 고른 이유')).toBeTruthy();
  expect(
    within(first!).getByText(textContentIs('전체 기간 수익률은 +10.0%예요.')),
  ).toBeTruthy();
  expect(
    within(first!).getByText(textContentIs('기간 중 최대 낙폭은 −20.0%예요.')),
  ).toBeTruthy();
  expect(
    within(first!).getByText(
      '한계 · 두 숫자 모두 지난 기간에 관측된 값이라 다음 기간의 결과를 알려주지는 않아요.',
    ),
  ).toBeTruthy();
  expect(
    within(explanation).getByText(
      '기여도는 계산으로 확인한 값이에요. 왜 그렇게 움직였는지는 이 결과만으로 알 수 없어요.',
    ),
  ).toBeTruthy();
  // 섹션 끝의 고정 문구와 같은 한계는 한계 목록에서 다시 보여주지 않는다.
  expect(within(explanation).queryByText(PAST_RESULT)).toBeNull();
  expect(screen.getAllByText(PAST_RESULT)).toHaveLength(1);
});

it('구간 범위는 사건과 흔한 오해를 보여주고, 범위를 바꿔도 다시 조회하지 않는다', async () => {
  renderSection({ initialScopeId: 'I1' });
  const explanation = await findLayer('가능한 설명과 한계');

  expect(
    screen.getByRole('button', { name: '구간 1' }).getAttribute('aria-pressed'),
  ).toBe('true');
  expect(
    within(explanation).getByText(
      '“이 구간에서 버틴 자산은 다음에도 버틴다”라고 생각하기 쉬워요.',
    ),
  ).toBeTruthy();
  expect(
    within(explanation).getByText(
      '이 구간에서 관측된 결과예요. 다음 하락에서도 같은 자산이 버틴다는 뜻은 아니에요.',
    ),
  ).toBeTruthy();
  expect(
    within(
      screen.getByRole('region', { name: '출처로 확인한 사건' }),
    ).getByRole('heading', { name: 'WHO의 코로나19 팬데믹 선언' }),
  ).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: '전체 기간' }));
  expect(
    screen
      .getByRole('button', { name: '전체 기간' })
      .getAttribute('aria-pressed'),
  ).toBe('true');
  expect(
    within(
      screen.getByRole('region', { name: '출처로 확인한 사건' }),
    ).getByText(/구간을 골라 보세요/),
  ).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: '구간 2' }));
  expect(
    screen.getByRole('group', { name: '핵심 수치' }).querySelector('strong')
      ?.textContent,
  ).toBe('+17.0%');
  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
});

it('해석 조회에 실패하면 섹션 안에서 다시 시도한다', async () => {
  vi.mocked(getResultInterpretation).mockRejectedValueOnce(
    new Error('해석 연결 실패'),
  );
  renderSection({ initialScopeId: 'P' });

  expect(await screen.findByText('결과 해석을 불러오지 못했어요')).toBeTruthy();
  expect(screen.getByText('해석 연결 실패')).toBeTruthy();
  expect(screen.getByText(PAST_RESULT)).toBeTruthy();

  await userEvent.click(
    screen.getByRole('button', { name: '해석 다시 불러오기' }),
  );

  expect(await findLayer('계산으로 확인한 사실')).toBeTruthy();
  expect(getResultInterpretation).toHaveBeenCalledTimes(2);
});

it('튜터를 켤 수 없으면 AI 챗봇 안내를 보여주지 않는다', async () => {
  vi.mocked(getResultInterpretation).mockResolvedValue({
    ...mockResultInterpretation,
    capabilities: { tutorAvailable: false },
  });
  renderSection({ initialScopeId: 'P' });

  expect(await findLayer('가능한 설명과 한계')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'AI 챗봇과 같이 읽어 보기' }),
  ).toBeNull();
});

it('AI 챗봇과 같이 읽어 보기는 지금 보고 있는 범위로 채팅 창을 연다', async () => {
  renderSection({ initialScopeId: 'P' });
  await findLayer('가능한 설명과 한계');

  await userEvent.click(
    screen.getByRole('button', { name: 'AI 챗봇과 같이 읽어 보기' }),
  );
  expect(onOpenTutor).toHaveBeenLastCalledWith('P');

  await userEvent.click(screen.getByRole('button', { name: '구간 2' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'AI 챗봇과 같이 읽어 보기' }),
  );
  expect(onOpenTutor).toHaveBeenLastCalledWith('I2');
  expect(onOpenTutor).toHaveBeenCalledTimes(2);
});

it('보이는 문구에 채점·추천·없는 지표 표현이 없다', async () => {
  renderSection({ initialScopeId: 'P' });
  await findLayer('가능한 설명과 한계');
  const forbidden = ['정답', '최적', '추천', '적중', '변동성'];

  for (const tab of ['전체 기간', '구간 1', '구간 2']) {
    await userEvent.click(screen.getByRole('button', { name: tab }));
    const text = screen.getByRole('region', { name: '결과 해석' }).textContent;
    for (const word of forbidden) expect(text).not.toContain(word);
  }
});
