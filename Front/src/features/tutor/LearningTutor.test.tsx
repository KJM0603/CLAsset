// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ApiError } from '@/api/client';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import LearningTutor from './LearningTutor';
import {
  getLearningTutorCapabilities,
  postLearningTutorTurn,
  type LearningTutorReply,
} from './learningApi';

vi.mock('./learningApi');
beforeEach(() => {
  vi.mocked(getLearningTutorCapabilities).mockResolvedValue({
    tutorAvailable: true,
  });
  vi.mocked(postLearningTutorTurn).mockResolvedValue(reply());
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function reply(): LearningTutorReply {
  return {
    scope: mockResultInterpretation.overview,
    response: {
      turnId: 'turn-test',
      source: 'LLM',
      scopeId: 'C1',
      factIds: [],
      issueIds: [],
      explanation: {
        feedback: null,
        body: '채권에도 위험이 있을 수 있어요.',
        limit: null,
        conceptIds: [],
        misconceptionIds: [],
      },
      next: { id: 'Q.FREE', text: '어떤 점이 궁금한가요?', chips: [] },
      notice: null,
    },
  };
}

function show(pageId = 'C1-01') {
  return (
    <MemoryRouter>
      <LearningTutor target={{ mode: 'C1', pageId }} label="기초 개념" />
    </MemoryRouter>
  );
}

async function openAndSend() {
  fireEvent.click(await screen.findByRole('button', { name: 'AI 챗봇 열기' }));
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '채권이 무엇인가요?' },
  });
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
}

it('hides the launcher when the server disables the feature', async () => {
  vi.mocked(getLearningTutorCapabilities).mockResolvedValue({
    tutorAvailable: false,
  });
  render(show());
  await waitFor(() =>
    expect(getLearningTutorCapabilities).toHaveBeenCalledOnce(),
  );
  expect(screen.queryByRole('button', { name: 'AI 챗봇 열기' })).toBeNull();
});

it('sends only lesson identifiers and user text and shows a grounded reply', async () => {
  render(show());
  await openAndSend();
  expect(
    await screen.findByText('채권에도 위험이 있을 수 있어요.'),
  ).toBeTruthy();
  expect(postLearningTutorTurn).toHaveBeenCalledWith(
    { mode: 'C1', pageId: 'C1-01' },
    '채권이 무엇인가요?',
    [],
    expect.any(AbortSignal),
    undefined,
  );
});

it('closes on Escape, returns focus and preserves this page conversation', async () => {
  render(show());
  await openAndSend();
  await screen.findByText('채권에도 위험이 있을 수 있어요.');
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'AI 챗봇 열기' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'AI 챗봇 열기' }));
  expect(screen.getByText('채권에도 위험이 있을 수 있어요.')).toBeTruthy();
});

it('aborts a pending turn and clears conversation when the page changes', async () => {
  let resolve!: (value: LearningTutorReply) => void;
  vi.mocked(postLearningTutorTurn).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = render(show());
  await openAndSend();
  const signal = vi.mocked(postLearningTutorTurn).mock.calls[0]![3];
  view.rerender(show('C1-02'));
  expect(signal.aborted).toBe(true);
  resolve(reply());
  fireEvent.click(await screen.findByRole('button', { name: 'AI 챗봇 열기' }));
  expect(screen.queryByText('채권에도 위험이 있을 수 있어요.')).toBeNull();
});

it('prevents duplicate submits while waiting', async () => {
  vi.mocked(postLearningTutorTurn).mockImplementation(
    () => new Promise(() => {}),
  );
  render(show());
  await openAndSend();
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '다른 질문' },
  });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
  expect(postLearningTutorTurn).toHaveBeenCalledOnce();
});

it('shows the submitted question before the pending reply, then replaces only the pending reply', async () => {
  let resolve!: (value: LearningTutorReply) => void;
  vi.mocked(postLearningTutorTurn).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  render(show());
  await openAndSend();
  const question = screen.getByText('채권이 무엇인가요?');
  const pendingReply = screen.getByText('답변을 생성하고 있어요');
  expect(
    question.compareDocumentPosition(pendingReply) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.getByRole('textbox')).toHaveProperty('value', '');
  expect(screen.queryByText('채권에도 위험이 있을 수 있어요.')).toBeNull();
  expect(pendingReply.closest('[aria-busy="true"]')).toBeNull();

  await act(async () => resolve(reply()));
  expect(screen.getAllByText('채권이 무엇인가요?')).toHaveLength(1);
  expect(screen.getByText('채권에도 위험이 있을 수 있어요.')).toBeTruthy();
  expect(screen.queryByText('답변을 생성하고 있어요')).toBeNull();
});

it('keeps a failed question visible and restores the draft without duplicating it on retry', async () => {
  vi.mocked(postLearningTutorTurn).mockRejectedValueOnce(new Error('offline'));
  render(show());
  await openAndSend();
  await screen.findByRole('alert');
  expect(
    screen.getByText('채권이 무엇인가요?', { selector: 'p' }),
  ).toBeTruthy();
  expect(screen.getByRole('textbox')).toHaveProperty(
    'value',
    '채권이 무엇인가요?',
  );
  expect(screen.queryByText('답변을 생성하고 있어요')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  await screen.findByText('채권에도 위험이 있을 수 있어요.');
  expect(screen.getAllByText('채권이 무엇인가요?')).toHaveLength(1);
  expect(vi.mocked(postLearningTutorTurn).mock.calls[1]![2]).toEqual([]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('locks an expired server result and preserves the learning screen', async () => {
  vi.mocked(postLearningTutorTurn).mockRejectedValue(
    new ApiError({
      status: 410,
      code: 'TUTOR_CONTEXT_EXPIRED',
      message: '전략을 다시 실행해 주세요.',
    }),
  );
  render(show());
  await openAndSend();
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    '전략을 다시 실행해 주세요.',
  );
  expect(screen.getByRole('textbox')).toHaveProperty('disabled', true);
  expect(screen.getByRole('button', { name: 'AI 챗봇 닫기' })).toBeTruthy();
});

it('renders reviewed pre-decision sources without lab portfolio links', async () => {
  const response = reply();
  response.response.source = 'REVIEWED_MATERIAL';
  response.response.knowledge = {
    status: 'CITED',
    corpusVersion: 'v1',
    retrieverVersion: 'v1',
    references: [
      {
        id: 'N04',
        title: '채권 위험',
        limit: '원금 보장이 아니에요.',
        citations: [
          {
            id: 'SEC',
            title: '공식 채권 안내',
            authority: 'government_regulator',
            url: 'https://www.investor.gov/bonds',
          },
        ],
      },
    ],
  };
  vi.mocked(postLearningTutorTurn).mockResolvedValue(response);
  render(show());
  await openAndSend();
  expect(await screen.findByText('검수된 학습 자료')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: '설명 근거 · 채권 위험' }),
  );
  expect(
    screen.getByRole('link', { name: '공식 채권 안내' }).getAttribute('href'),
  ).toBe('https://www.investor.gov/bonds');
});

it('carries the server topic through follow-ups and clears it on another page', async () => {
  const response = reply();
  response.response.searchTopic = '채권 원금 보장';
  vi.mocked(postLearningTutorTurn).mockResolvedValue(response);
  const view = render(show());
  await openAndSend();
  await screen.findByText('채권에도 위험이 있을 수 있어요.');
  for (let i = 0; i < 3; i++) {
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '왜요?' },
    });
    fireEvent.click(screen.getByRole('button', { name: '보내기' }));
    await waitFor(() =>
      expect(
        screen.getAllByText('채권에도 위험이 있을 수 있어요.'),
      ).toHaveLength(i + 2),
    );
    expect(vi.mocked(postLearningTutorTurn).mock.calls[i + 1]![4]).toBe(
      '채권 원금 보장',
    );
  }
  expect(vi.mocked(postLearningTutorTurn).mock.calls[3]![2]).toHaveLength(2);
  view.rerender(show('C1-02'));
  await openAndSend();
  await screen.findByText('채권에도 위험이 있을 수 있어요.');
  expect(vi.mocked(postLearningTutorTurn).mock.calls[4]![4]).toBeUndefined();
  expect(vi.mocked(postLearningTutorTurn).mock.calls[4]![2]).toEqual([]);
});
