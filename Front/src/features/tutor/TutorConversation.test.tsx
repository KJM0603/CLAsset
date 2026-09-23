// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ApiError } from '@/api/client';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import { textContentIs } from '@/test/textContent';
import { postTutorTurn } from './api';
import TutorConversation from './TutorConversation';
import type { TutorTurnResponse } from './types';

vi.mock('./api');

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const scope = mockResultInterpretation.intervals[0]!;
const PRIVACY_NOTICE =
  '입력한 내용은 답변을 만들기 위해 외부 AI(SSAFY GMS)로 전송돼요. 개인정보는 적지 마세요. AI 답변은 틀릴 수 있고 투자 조언이 아니에요.';
const CHECK_QUESTION = '이 설명에서 새롭게 알게 된 점은 무엇인가요?';
const PENDING_TEXT = '답변을 생성하고 있어요';

function reply(overrides: Partial<TutorTurnResponse> = {}): TutorTurnResponse {
  return {
    turnId: 'turn-1',
    source: 'LLM',
    scopeId: 'I1',
    factIds: ['I1.TOP_NEG'],
    issueIds: [202003110001],
    explanation: {
      feedback: '예상과 달랐군요. 어떤 점이 달랐는지 같이 짚어 봐요.',
      body: '이 구간 수익률은 {{I1.RETURN}}였어요. 버텨 준 자산이 있으면 전체 하락이 줄 수 있어요.',
      limit: '이 결과만으로 원인을 확인할 수는 없어요({{I9.UNKNOWN}}).',
      conceptIds: ['C.DIVERSIFICATION_OFFSET'],
      misconceptionIds: ['M.GOLD_ALWAYS_UP_IN_CRISIS'],
    },
    next: {
      id: 'Q.CHECK',
      text: CHECK_QUESTION,
      chips: ['잘 모르겠어요', '쉬운 말로 다시 설명해 주세요'],
    },
    notice: null,
    ...overrides,
  };
}

function renderPanel() {
  render(
    <MemoryRouter>
      <TutorConversation
        visible
        portfolioId={1}
        scope={scope}
        concepts={mockResultInterpretation.concepts}
        misconceptions={mockResultInterpretation.misconceptions}
        issues={mockResultIssues}
      />
    </MemoryRouter>,
  );
  return screen.getByRole('region', { name: '구간 1 대화' });
}

const chipGroup = (panel: HTMLElement) =>
  within(panel).queryByRole('group', { name: '답 고르기' });

async function clickChip(panel: HTMLElement, label: string) {
  await userEvent.click(
    within(chipGroup(panel)!).getByRole('button', { name: label }),
  );
}

async function sendText(panel: HTMLElement, text: string) {
  await userEvent.type(within(panel).getByRole('textbox'), text);
  await userEvent.click(within(panel).getByRole('button', { name: '보내기' }));
}

const requestAt = (index: number) =>
  vi.mocked(postTutorTurn).mock.calls[index]?.[0];

it('턴 0은 요청 없이 핵심 수치와 성찰 질문, 선택지 칩으로 바로 보여준다', () => {
  const panel = renderPanel();

  expect(
    within(panel).getByText(
      textContentIs('이 구간의 포트폴리오 수익률은 −20.0%예요.'),
    ),
  ).toBeTruthy();
  expect(within(panel).getByText(scope.question.text)).toBeTruthy();
  expect(
    within(chipGroup(panel)!)
      .getAllByRole('button')
      .map((chip) => chip.textContent),
  ).toEqual(scope.question.choices.map((choice) => choice.label));
  expect(within(panel).getByText(PRIVACY_NOTICE)).toBeTruthy();
  expect(within(panel).getByText('0 / 500')).toBeTruthy();
  expect(postTutorTurn).not.toHaveBeenCalled();
});

it('칩을 고르면 Q.EXPECTATION과 choiceId로 묻고, 답을 이미 가진 자료로 텍스트로만 그린다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(reply());
  const panel = renderPanel();

  await clickChip(panel, '예상과 달랐어요');

  expect(postTutorTurn).toHaveBeenCalledWith(
    {
      portfolioId: 1,
      scopeId: 'I1',
      questionId: 'Q.EXPECTATION',
      questionText: scope.question.text,
      choiceId: 'UNEXPECTED',
      prior: [],
    },
    expect.any(AbortSignal),
  );
  expect(requestAt(0)).not.toHaveProperty('message');
  expect(
    await within(panel).findByText(
      '예상과 달랐군요. 어떤 점이 달랐는지 같이 짚어 봐요.',
    ),
  ).toBeTruthy();
  expect(within(panel).getByText('AI 답변')).toBeTruthy();
  expect(
    within(panel).getByText(
      textContentIs(
        '이 구간 수익률은 −20.0%였어요. 버텨 준 자산이 있으면 전체 하락이 줄 수 있어요.',
      ),
    ),
  ).toBeTruthy();
  expect(
    within(panel).getByText(
      textContentIs('한계 · 이 결과만으로 원인을 확인할 수는 없어요(—).'),
    ),
  ).toBeTruthy();
  expect(
    within(panel).getByText(
      textContentIs(
        '이 구간 수익률을 가장 크게 끌어내린 자산은 주식이에요(−12.0%p).',
      ),
    ),
  ).toBeTruthy();
  // 개념·오해 카드는 제목만 접힌 채로, 사건은 한 줄로 보여준다.
  expect(
    within(panel).getByRole('button', {
      name: '개념 · 다른 자산이 버티면 전체 하락이 줄 수 있어요',
    }),
  ).toBeTruthy();
  expect(
    within(panel).getByRole('button', {
      name: '흔한 오해 · 금은 위기 때 반드시 오른다',
    }),
  ).toBeTruthy();
  expect(within(panel).getByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  expect(within(panel).getByText(CHECK_QUESTION)).toBeTruthy();
  expect(
    within(chipGroup(panel)!)
      .getAllByRole('button')
      .map((chip) => chip.textContent),
  ).toEqual(['잘 모르겠어요', '쉬운 말로 다시 설명해 주세요']);
});

it('답을 기다리는 동안 대기 표시를 보여주고 칩과 보내기를 막는다', async () => {
  let resolve: (value: TutorTurnResponse) => void = () => {};
  vi.mocked(postTutorTurn).mockReturnValue(
    new Promise((settle) => {
      resolve = settle;
    }),
  );
  const panel = renderPanel();

  await clickChip(panel, '잘 모르겠어요');

  expect(within(panel).getByText(PENDING_TEXT)).toBeTruthy();
  expect(within(panel).getByText('잘 모르겠어요')).toBeTruthy();
  expect(
    within(panel)
      .getByText('잘 모르겠어요')
      .compareDocumentPosition(within(panel).getByText(PENDING_TEXT)) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(chipGroup(panel)).toBeNull();
  await userEvent.type(within(panel).getByRole('textbox'), '질문');
  expect(
    (within(panel).getByRole('button', { name: '보내기' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);

  resolve(reply());
  expect(await within(panel).findByText(CHECK_QUESTION)).toBeTruthy();
  expect(within(panel).queryByText(PENDING_TEXT)).toBeNull();
});

it('직접 쓴 답은 글자 수를 세고 다음 질문 ID와 message로 보낸다', async () => {
  vi.mocked(postTutorTurn)
    .mockResolvedValueOnce(reply())
    .mockResolvedValueOnce(reply({ turnId: 'turn-2' }));
  const panel = renderPanel();
  await clickChip(panel, '예상과 달랐어요');
  await within(panel).findByText(CHECK_QUESTION);

  const textbox = within(panel).getByRole('textbox');
  expect(textbox.getAttribute('maxlength')).toBe('500');
  const answer = '채권이 버텨 줬어요';
  await userEvent.type(textbox, answer);
  expect(within(panel).getByText(`${answer.length} / 500`)).toBeTruthy();
  await userEvent.click(within(panel).getByRole('button', { name: '보내기' }));

  expect(requestAt(1)).toEqual({
    portfolioId: 1,
    scopeId: 'I1',
    questionId: 'Q.CHECK',
    // 서버는 대화를 저장하지 않으므로 지금 답하는 질문 문장도 화면이 보낸다.
    questionText: CHECK_QUESTION,
    message: answer,
    prior: [
      { tutorQuestion: scope.question.text, userAnswer: '예상과 달랐어요' },
    ],
  });
  expect((textbox as HTMLTextAreaElement).value).toBe('');
  expect(within(panel).getByText('0 / 500')).toBeTruthy();
});

it('준비된 설명과 학습 안내 응답에는 배지와 서버 안내를 붙인다', async () => {
  vi.mocked(postTutorTurn)
    .mockResolvedValueOnce(reply({ source: 'TEMPLATE_FALLBACK' }))
    .mockResolvedValueOnce(
      reply({
        source: 'TEMPLATE_REDIRECT',
        notice:
          '이 결과만으로 원인이라고 확인할 수는 없어요. 가능한 설명 중 하나로 함께 살펴봐요.',
      }),
    );
  const panel = renderPanel();

  await clickChip(panel, '잘 모르겠어요');
  expect(await within(panel).findByText('준비된 설명')).toBeTruthy();

  await sendText(panel, '삼성전자 사도 돼요?');
  expect(await within(panel).findByText('학습 안내')).toBeTruthy();
  expect(
    within(panel).getByText(
      '이 결과만으로 원인이라고 확인할 수는 없어요. 가능한 설명 중 하나로 함께 살펴봐요.',
    ),
  ).toBeTruthy();
});

it.each([
  [
    404,
    'TUTOR_DISABLED',
    'AI 챗봇을 지금은 사용할 수 없어요. 위의 결과 해석은 그대로 볼 수 있어요.',
    true,
  ],
  [
    429,
    'TUTOR_RATE_LIMITED',
    'AI 챗봇 사용 한도에 닿았어요. 잠시 뒤 다시 시도해 주세요.',
    false,
  ],
  [
    503,
    'TUTOR_BUSY',
    'AI 챗봇이 다른 질문을 처리하고 있어요. 잠시 뒤 다시 시도해 주세요.',
    false,
  ],
  [
    0,
    'NETWORK_ERROR',
    '챗봇의 답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    false,
  ],
  // 같은 404여도 튜터가 꺼진 것이 아니면 입력을 잠그지 않는다.
  [
    404,
    'RESULT_NOT_FOUND',
    '챗봇의 답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    false,
  ],
])(
  '튜터 오류 %s(%s)는 대화 안에서만 알린다',
  async (status, code, message, locked) => {
    vi.mocked(postTutorTurn).mockRejectedValue(
      new ApiError({ status, code, message: '서버 문구' }),
    );
    const panel = renderPanel();

    await clickChip(panel, '잘 모르겠어요');

    expect((await within(panel).findByRole('alert')).textContent).toBe(message);
    // 보내지 못한 답은 대화에 남기지 않는다.
    expect(
      within(panel).queryByText('챗봇이 답을 준비하고 있어요.'),
    ).toBeNull();
    expect(
      (within(panel).getByRole('textbox') as HTMLTextAreaElement).disabled,
    ).toBe(locked);
    expect(chipGroup(panel) === null).toBe(locked);
  },
);

it('보내지 못한 글은 입력창에 돌려놓는다', async () => {
  vi.mocked(postTutorTurn).mockRejectedValue(
    new ApiError({ status: 503, code: 'TUTOR_BUSY', message: '바빠요' }),
  );
  const panel = renderPanel();

  await sendText(panel, '왜 떨어졌나요?');

  await within(panel).findByRole('alert');
  expect(
    (within(panel).getByRole('textbox') as HTMLTextAreaElement).value,
  ).toBe('왜 떨어졌나요?');
  expect(requestAt(0)).toMatchObject({
    questionId: 'Q.EXPECTATION',
    message: '왜 떨어졌나요?',
  });
  expect(requestAt(0)).not.toHaveProperty('choiceId');
});

it('직전 문답은 응답을 받은 것 가운데 마지막 두 개만 보낸다', async () => {
  vi.mocked(postTutorTurn)
    .mockResolvedValueOnce(reply())
    .mockResolvedValueOnce(
      reply({
        next: { id: 'Q.SUMMARY', text: '내 말로 정리해 볼까요?', chips: [] },
      }),
    )
    .mockResolvedValueOnce(
      reply({
        next: { id: 'Q.FREE', text: '더 궁금한 점이 있나요?', chips: [] },
      }),
    )
    .mockResolvedValueOnce(reply());
  const panel = renderPanel();

  await clickChip(panel, '예상과 달랐어요');
  await within(panel).findByText(CHECK_QUESTION);
  await clickChip(panel, '잘 모르겠어요');
  await within(panel).findByText('내 말로 정리해 볼까요?');
  await sendText(panel, '주식이 크게 끌어내렸어요');
  await within(panel).findByText('더 궁금한 점이 있나요?');
  await sendText(panel, '금은 왜 버텼나요?');

  expect(postTutorTurn).toHaveBeenCalledTimes(4);
  expect(requestAt(3)).toEqual({
    portfolioId: 1,
    scopeId: 'I1',
    questionId: 'Q.FREE',
    questionText: '더 궁금한 점이 있나요?',
    message: '금은 왜 버텼나요?',
    prior: [
      { tutorQuestion: CHECK_QUESTION, userAnswer: '잘 모르겠어요' },
      {
        tutorQuestion: '내 말로 정리해 볼까요?',
        userAnswer: '주식이 크게 끌어내렸어요',
      },
    ],
  });
});

it('모델 문장은 HTML로 해석하지 않는다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(
    reply({
      explanation: {
        ...reply().explanation,
        feedback: '<img src=x onerror="alert(1)">안녕하세요',
      },
    }),
  );
  const panel = renderPanel();

  await clickChip(panel, '잘 모르겠어요');

  expect(
    await within(panel).findByText('<img src=x onerror="alert(1)">안녕하세요'),
  ).toBeTruthy();
  expect(panel.querySelector('img')).toBeNull();
});

it('Enter를 누르면 쓴 답을 보낸다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(reply());
  const panel = renderPanel();

  await userEvent.type(within(panel).getByRole('textbox'), '질문이에요{Enter}');

  expect(requestAt(0)).toMatchObject({ message: '질문이에요' });
});

it('개념·오해 카드는 접힌 채로 나오고, 펼치면 본문·한계와 새 탭으로 여는 학습 링크가 보인다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(reply());
  const panel = renderPanel();
  await clickChip(panel, '예상과 달랐어요');

  const concept = await within(panel).findByRole('button', {
    name: '개념 · 다른 자산이 버티면 전체 하락이 줄 수 있어요',
  });
  expect(concept.getAttribute('aria-expanded')).toBe('false');
  expect(within(panel).queryByText(/분산은 수익 보장이 아니라/)).toBeNull();
  expect(within(panel).queryByRole('link', { name: /다시 보기/ })).toBeNull();

  await userEvent.click(concept);

  expect(concept.getAttribute('aria-expanded')).toBe('true');
  expect(within(panel).getByText(/분산은 수익 보장이 아니라/)).toBeTruthy();
  expect(
    within(panel).getByText(
      '한계 · 이번 구간에서 버틴 자산이 다음 하락에서도 버틴다는 보장은 없어요.',
    ),
  ).toBeTruthy();
  // 채팅 창에서 화면을 떠나면 대화가 사라지므로 학습 링크는 새 탭으로 연다.
  const link = within(panel).getByRole('link', {
    name: 'Chapter 1 · 집중과 분산 다시 보기',
  });
  expect(link.getAttribute('href')).toBe('/learning/chapters/1/C1-24');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');

  await userEvent.click(
    within(panel).getByRole('button', {
      name: '흔한 오해 · 금은 위기 때 반드시 오른다',
    }),
  );
  expect(within(panel).getByText(/금도 함께 떨어질 수 있어요/)).toBeTruthy();

  await userEvent.click(concept);
  expect(concept.getAttribute('aria-expanded')).toBe('false');
  expect(within(panel).queryByText(/분산은 수익 보장이 아니라/)).toBeNull();
});

it('사건 상세도 대화가 사라지지 않게 새 탭으로 연다', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(reply());
  const panel = renderPanel();
  await clickChip(panel, '예상과 달랐어요');

  const detail = await within(panel).findByRole('link', {
    name: 'WHO의 코로나19 팬데믹 선언 상세 보기',
  });
  expect(detail.getAttribute('href')).toBe(
    '/rehearsal/result/1/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  );
  expect(detail.getAttribute('target')).toBe('_blank');
  expect(detail.getAttribute('rel')).toBe('noopener noreferrer');
});

it.each([
  ['목록에 다 들어오면 맨 아래로', 900, 700],
  ['목록보다 길면 방금 보낸 말부터 보이게', 500, 488],
])('새 답이 오면 대화 목록을 내린다: %s', async (_, answerTop, expected) => {
  vi.mocked(postTutorTurn).mockResolvedValue(reply());
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(
    answerTop,
  );
  const panel = renderPanel();
  const list = panel.querySelector('ol')!.parentElement!;
  Object.defineProperty(list, 'scrollHeight', { value: 1000 });
  Object.defineProperty(list, 'clientHeight', { value: 300 });
  const scrollTo = vi.fn();
  list.scrollTo = scrollTo;

  await clickChip(panel, '예상과 달랐어요');
  await within(panel).findByText(CHECK_QUESTION);

  // 보내는 중 표시가 생겼을 때 한 번, 답이 왔을 때 한 번.
  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(scrollTo).toHaveBeenLastCalledWith({ top: expected });
  vi.restoreAllMocks();
});

it('returns the server topic even after substantive text leaves the two-turn history', async () => {
  vi.mocked(postTutorTurn).mockResolvedValue(
    reply({ searchTopic: '채권 원금 보장', next: null }),
  );
  const panel = renderPanel();
  await sendText(panel, '채권 원금 보장');
  for (let i = 0; i < 3; i++) {
    await sendText(panel, '왜요?');
    expect(requestAt(i + 1)?.searchTopic).toBe('채권 원금 보장');
  }
  expect(requestAt(3)?.prior).toHaveLength(2);
  expect(requestAt(3)?.prior.map((item) => item.userAnswer)).toEqual([
    '왜요?',
    '왜요?',
  ]);
});
