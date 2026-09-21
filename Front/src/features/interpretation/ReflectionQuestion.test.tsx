// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import { getResultInterpretation } from './api';
import InterpretationSection from './InterpretationSection';
import ReflectionQuestion from './ReflectionQuestion';
import { useResultInterpretation } from './useResultInterpretation';

vi.mock('./api');

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const GRADING_WORDS = ['정답', '오답', '틀렸', '점수'];
const question = mockResultInterpretation.overview.question;

function QuestionHarness({ onSelect }: { onSelect: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <ReflectionQuestion
      question={question}
      selectedChoiceId={selected}
      onSelect={(id) => {
        onSelect(id);
        setSelected(id);
      }}
    />
  );
}

function SectionHarness({ scopeId }: { scopeId: string }) {
  const interpretation = useResultInterpretation(1, true);
  return (
    <MemoryRouter>
      <InterpretationSection
        portfolioId={1}
        selectedScopeId={scopeId}
        onSelectScope={() => {}}
        interpretation={interpretation}
        onOpenTutor={() => {}}
        issues={mockResultIssues}
        issuesLoading={false}
        issuesError={null}
        issueDetailState={null}
      />
    </MemoryRouter>
  );
}

const cardTitles = (layer: HTMLElement) =>
  within(layer)
    .getAllByRole('article')
    .map((card) => card.querySelector('h4')?.textContent)
    .filter(Boolean);

it('잘 모르겠어요와 설명 먼저 볼게요를 포함한 선택지를 모두 보여주고 채점하지 않는다', async () => {
  const onSelect = vi.fn();
  const { container } = render(<QuestionHarness onSelect={onSelect} />);

  const choices = within(
    screen.getByRole('group', { name: question.text }),
  ).getAllByRole('button');
  expect(choices.map((button) => button.textContent)).toEqual([
    '예상했던 결과예요',
    '예상보다 움직임이 컸어요',
    '예상과 달랐어요',
    '잘 모르겠어요',
    '설명 먼저 볼게요',
  ]);

  for (const choice of question.choices) {
    await userEvent.click(screen.getByRole('button', { name: choice.label }));
    expect(
      screen
        .getByRole('button', { name: choice.label })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    for (const word of GRADING_WORDS) {
      expect(container.textContent).not.toContain(word);
    }
  }
  expect(onSelect.mock.calls.map(([id]) => id)).toEqual(
    question.choices.map((choice) => choice.id),
  );
  expect(screen.getByRole('status').textContent).toBe(
    '고른 답에 맞춰 아래 설명을 이어서 보여 드릴게요.',
  );
});

it('잘 모르겠어요를 고르면 이어지는 개념을 쉬운 말부터 보여준다', async () => {
  vi.mocked(getResultInterpretation).mockResolvedValue(
    mockResultInterpretation,
  );
  render(<SectionHarness scopeId="P" />);
  const explanation = await screen.findByRole('region', {
    name: '가능한 설명과 한계',
  });
  expect(within(explanation).queryByText('쉬운 말로')).toBeNull();

  const reflection = screen.getByRole('region', { name: question.text });
  await userEvent.click(
    within(reflection).getByRole('button', { name: '잘 모르겠어요' }),
  );

  expect(within(reflection).getByRole('status').textContent).toBe(
    '괜찮아요. 아래 설명을 쉬운 말부터 보여 드릴게요.',
  );
  const [first] = within(explanation).getAllByRole('article');
  const easier = within(first!).getByText(
    '마지막에 얼마가 되었는지와, 가는 길에 얼마나 떨어졌었는지는 다른 이야기예요. 두 숫자를 같이 봐야 전체 모습이 보여요.',
  );
  const body = within(first!).getByText(
    '누적 수익률은 시작과 끝의 변화만 보여줘요. 그 사이에 얼마나 크게 떨어졌는지는 최대 낙폭을 함께 봐야 알 수 있어요.',
  );
  expect(
    easier.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(within(explanation).getAllByText('쉬운 말로')).toHaveLength(1);
  for (const word of GRADING_WORDS) {
    expect(reflection.textContent).not.toContain(word);
  }
});

it('고른 답이 먼저 보여 달라는 개념부터 설명한다', async () => {
  vi.mocked(getResultInterpretation).mockResolvedValue(
    mockResultInterpretation,
  );
  render(<SectionHarness scopeId="I1" />);
  const explanation = await screen.findByRole('region', {
    name: '가능한 설명과 한계',
  });
  expect(cardTitles(explanation)).toEqual([
    '최대 낙폭은 이전 최고점에서 가장 크게 떨어진 폭이에요',
    '다른 자산이 버티면 전체 하락이 줄 수 있어요',
    '금은 이자 대신 시장가격으로 결과가 정해져요',
  ]);

  const reflection = screen.getByRole('region', {
    name: '이 구간의 결과는 예상했던 것과 비슷했나요?',
  });
  await userEvent.click(
    within(reflection).getByRole('button', { name: '예상과 달랐어요' }),
  );

  expect(cardTitles(explanation)).toEqual([
    '다른 자산이 버티면 전체 하락이 줄 수 있어요',
    '금은 이자 대신 시장가격으로 결과가 정해져요',
    '최대 낙폭은 이전 최고점에서 가장 크게 떨어진 폭이에요',
  ]);
});
