// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { ResultInterpretationState } from '@/features/interpretation/useResultInterpretation';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import { postTutorTurn } from './api';
import TutorWidget from './TutorWidget';
import type { TutorTurnRequest, TutorTurnResponse } from './types';
import { useTutorWindow } from './useTutorWindow';

vi.mock('./api');

const HINT = '저는 AI 챗봇이에요. 이 결과, 같이 읽어 볼까요?';
const OVERVIEW_QUESTION = '이 전략의 전체 결과는 예상했던 것과 비슷했나요?';
const INTERVAL_QUESTION = '이 구간의 결과는 예상했던 것과 비슷했나요?';

/** 어느 범위에 보낸 답인지 보이도록 범위 ID를 문장에 넣어 돌려준다. */
function replyTo(request: TutorTurnRequest): TutorTurnResponse {
  return {
    turnId: `turn-${request.scopeId}`,
    source: 'LLM',
    scopeId: request.scopeId,
    factIds: [],
    issueIds: [],
    explanation: {
      feedback: `${request.scopeId} 범위에서 같이 짚어 봐요.`,
      body: null,
      limit: null,
      conceptIds: [],
      misconceptionIds: [],
    },
    next: null,
    notice: null,
  };
}

beforeEach(() => {
  vi.mocked(postTutorTurn).mockImplementation((request) =>
    Promise.resolve(replyTo(request)),
  );
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const success: ResultInterpretationState = {
  status: 'success',
  data: mockResultInterpretation,
};

function Harness({ state }: { state: ResultInterpretationState }) {
  const tutor = useTutorWindow();
  return (
    <MemoryRouter>
      <button onClick={() => tutor.openAt('I1')}>구간 1로 열기</button>
      <TutorWidget
        state={state}
        tutor={tutor}
        fallbackScopeId="P"
        portfolioId={1}
        issues={mockResultIssues}
      />
    </MemoryRouter>
  );
}

const renderWidget = (state: ResultInterpretationState = success) =>
  render(<Harness state={state} />);
const launcher = () => screen.getByRole('button', { name: 'AI 챗봇 열기' });
const tutorWindow = () => screen.getByRole('dialog', { name: 'AI 챗봇' });
const pressedScope = (name: string) =>
  within(screen.getByRole('group', { name: '챗봇과 읽을 범위' }))
    .getByRole('button', { name })
    .getAttribute('aria-pressed');

async function answer(label: string) {
  await userEvent.click(
    within(
      within(tutorWindow()).getByRole('group', { name: '답 고르기' }),
    ).getByRole('button', { name: label }),
  );
}

/** Tailwind `sm` 미만 화면인 것처럼 `matchMedia`를 흉내 낸다. */
function stubNarrowScreen() {
  vi.stubGlobal('matchMedia', (query: string): Partial<MediaQueryList> => ({
    matches: query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

it('좁은 화면에서는 화면을 덮는 시트라 모달로 열고, 뒤의 화면을 막았다가 닫으면 푼다', async () => {
  stubNarrowScreen();
  try {
    renderWidget();
    const behind = screen.getByRole('button', { name: '구간 1로 열기' });

    await userEvent.click(launcher());

    expect(tutorWindow().getAttribute('aria-modal')).toBe('true');
    expect(behind.closest('[inert]')).not.toBeNull();
    expect(tutorWindow().closest('[inert]')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');

    await userEvent.click(
      within(tutorWindow()).getByRole('button', { name: 'AI 챗봇 닫기' }),
    );

    expect(behind.closest('[inert]')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(launcher());
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each<[string, ResultInterpretationState]>([
  [
    '튜터를 쓸 수 없을 때',
    {
      status: 'success',
      data: {
        ...mockResultInterpretation,
        capabilities: { tutorAvailable: false },
      },
    },
  ],
  ['해석을 불러오는 중', { status: 'loading' }],
  ['해석 조회 실패', { status: 'error', error: '해석 연결 실패' }],
])('%s에는 런처를 보여주지 않는다', (_, state) => {
  renderWidget(state);

  expect(screen.queryByRole('button', { name: 'AI 챗봇 열기' })).toBeNull();
  expect(screen.queryByText(HINT)).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('런처를 누르면 창이 열려 제목으로 포커스가 가고, 닫기 버튼과 Esc로 닫으면 런처로 돌아온다', async () => {
  renderWidget();
  expect(screen.queryByRole('dialog')).toBeNull();

  await userEvent.click(launcher());

  const dialog = tutorWindow();
  // 결과를 같이 보면서 대화하도록 비모달이다.
  expect(dialog.getAttribute('aria-modal')).toBeNull();
  expect(document.activeElement).toBe(
    within(dialog).getByRole('heading', { name: 'AI 챗봇' }),
  );
  expect(pressedScope('전체 기간')).toBe('true');
  expect(within(dialog).getByText(OVERVIEW_QUESTION)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'AI 챗봇 열기' })).toBeNull();

  await userEvent.click(
    within(dialog).getByRole('button', { name: 'AI 챗봇 닫기' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(launcher());

  await userEvent.click(launcher());
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(launcher());
});

it('안내 말풍선은 닫으면 다시 나오지 않는다', async () => {
  renderWidget();
  expect(screen.getByText(HINT)).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: '안내 닫기' }));

  expect(screen.queryByText(HINT)).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(launcher()).toBeTruthy();
});

it('안내 말풍선을 눌러도 창이 열리고, 한 번 연 뒤에는 말풍선을 다시 보여주지 않는다', async () => {
  renderWidget();

  await userEvent.click(screen.getByRole('button', { name: HINT }));
  expect(tutorWindow()).toBeTruthy();

  await userEvent.keyboard('{Escape}');
  expect(launcher()).toBeTruthy();
  expect(screen.queryByText(HINT)).toBeNull();
});

it('창을 닫았다 다시 열어도 대화가 남아 있다', async () => {
  renderWidget();
  await userEvent.click(launcher());
  await answer('잘 모르겠어요');
  expect(
    await within(tutorWindow()).findByText('P 범위에서 같이 짚어 봐요.'),
  ).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: 'AI 챗봇 닫기' }));
  await userEvent.click(launcher());

  const dialog = tutorWindow();
  expect(within(dialog).getByText('잘 모르겠어요')).toBeTruthy();
  expect(within(dialog).getByText('P 범위에서 같이 짚어 봐요.')).toBeTruthy();
  expect(postTutorTurn).toHaveBeenCalledTimes(1);
});

it('범위를 바꿨다 돌아와도 범위별 대화가 각각 남아 있다', async () => {
  renderWidget();
  await userEvent.click(launcher());
  await answer('잘 모르겠어요');
  await within(tutorWindow()).findByText('P 범위에서 같이 짚어 봐요.');

  const scopes = screen.getByRole('group', { name: '챗봇과 읽을 범위' });
  await userEvent.click(within(scopes).getByRole('button', { name: '구간 1' }));

  // 구간 1은 자기 성찰 질문에서 새로 시작하고, 전체 기간 대화는 보이지 않는다.
  const interval = within(tutorWindow()).getByRole('region', {
    name: '구간 1 대화',
  });
  expect(within(interval).getByText(INTERVAL_QUESTION)).toBeTruthy();
  expect(
    within(tutorWindow()).queryByRole('region', { name: '전체 기간 대화' }),
  ).toBeNull();
  await answer('예상과 달랐어요');
  expect(
    await within(interval).findByText('I1 범위에서 같이 짚어 봐요.'),
  ).toBeTruthy();
  expect(within(interval).queryByText('P 범위에서 같이 짚어 봐요.')).toBeNull();

  await userEvent.click(
    within(scopes).getByRole('button', { name: '전체 기간' }),
  );
  const overview = within(tutorWindow()).getByRole('region', {
    name: '전체 기간 대화',
  });
  expect(within(overview).getByText('P 범위에서 같이 짚어 봐요.')).toBeTruthy();
  expect(
    within(overview).queryByText('I1 범위에서 같이 짚어 봐요.'),
  ).toBeNull();

  await userEvent.click(within(scopes).getByRole('button', { name: '구간 1' }));
  expect(
    within(
      within(tutorWindow()).getByRole('region', { name: '구간 1 대화' }),
    ).getByText('I1 범위에서 같이 짚어 봐요.'),
  ).toBeTruthy();
  expect(postTutorTurn).toHaveBeenCalledTimes(2);
});

it('밖에서 범위를 정해 열면 그 범위가 선택되고, 이미 열려 있어도 창 안으로 포커스를 옮긴다', async () => {
  renderWidget();

  await userEvent.click(screen.getByRole('button', { name: '구간 1로 열기' }));
  expect(pressedScope('구간 1')).toBe('true');
  expect(within(tutorWindow()).getByText(INTERVAL_QUESTION)).toBeTruthy();

  await userEvent.click(
    within(screen.getByRole('group', { name: '챗봇과 읽을 범위' })).getByRole(
      'button',
      { name: '전체 기간' },
    ),
  );
  await userEvent.click(screen.getByRole('button', { name: '구간 1로 열기' }));

  expect(pressedScope('구간 1')).toBe('true');
  expect(document.activeElement).toBe(
    within(tutorWindow()).getByRole('heading', { name: 'AI 챗봇' }),
  );

  // 닫았다 런처로 다시 열면 마지막에 보던 범위로 연다.
  await userEvent.keyboard('{Escape}');
  await userEvent.click(launcher());
  expect(pressedScope('구간 1')).toBe('true');
});
