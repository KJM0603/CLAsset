// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api/client';
import { getTestContent, submitTestAnswers } from '@/features/diagnosis/api';
import { readTestResult } from '@/features/diagnosis/resultSession';
import { mockTestContent, mockTestResult } from '@/mocks/data/test';
import DiagnosisPage from '@/pages/DiagnosisPage';

vi.mock('@/features/diagnosis/api', () => ({
  getTestContent: vi.fn(),
  submitTestAnswers: vi.fn(),
}));

const getTestContentMock = vi.mocked(getTestContent);
const submitTestAnswersMock = vi.mocked(submitTestAnswers);

function setup() {
  return render(
    <MemoryRouter initialEntries={['/diagnosis']}>
      <Routes>
        <Route path="/diagnosis" element={<DiagnosisPage />} />
        <Route path="/diagnosis/result" element={<p>결과 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  getTestContentMock.mockResolvedValue(mockTestContent);
  submitTestAnswersMock.mockResolvedValue(mockTestResult);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('DiagnosisPage', () => {
  it('중앙 로고와 첫 캐릭터가 있는 시작 화면을 표시한다', async () => {
    setup();

    expect(
      await screen.findByRole('heading', { name: '나는 어떤 투자 동물일까?' }),
    ).toBeTruthy();
    expect(screen.getByRole('img', { name: 'CLAsset' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /거북이/ })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /햄스터/ })).toBeNull();
    expect(screen.queryByRole('img', { name: /유인원/ })).toBeNull();
    expect(screen.queryByRole('img', { name: /황소/ })).toBeNull();
    expect(screen.queryByRole('img', { name: /여왕개미/ })).toBeNull();
    expect(
      screen.getByText('총 12문항 · 약 3분 · 회원가입 없이 시작'),
    ).toBeTruthy();
  });

  it('선택 상태를 240ms 보여 준 뒤 다음 문항으로 자동 이동한다', async () => {
    setup();
    fireEvent.click(
      await screen.findByRole('button', { name: '테스트 시작하기' }),
    );

    const firstAnswer = screen.getByRole('radio', {
      name: mockTestContent.questions[0]!.responses[0]!.text,
    });
    vi.useFakeTimers();
    fireEvent.click(firstAnswer);

    expect(firstAnswer.getAttribute('aria-checked')).toBe('true');
    act(() => vi.advanceTimersByTime(239));
    expect(
      screen.getByText(mockTestContent.questions[0]!.question),
    ).toBeTruthy();

    act(() => vi.advanceTimersByTime(1));
    expect(
      screen.getByText(mockTestContent.questions[1]!.question),
    ).toBeTruthy();
  });

  it('마지막 응답 뒤 조회한 콘텐츠 버전과 답변을 제출한다', async () => {
    const singleQuestionContent = {
      ...mockTestContent,
      questions: [mockTestContent.questions[0]!],
    };
    getTestContentMock.mockResolvedValue(singleQuestionContent);
    setup();

    fireEvent.click(
      await screen.findByRole('button', { name: '테스트 시작하기' }),
    );
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole('radio', {
        name: singleQuestionContent.questions[0].responses[0]!.text,
      }),
    );
    await act(async () => vi.advanceTimersByTimeAsync(240));

    expect(submitTestAnswersMock).toHaveBeenCalledWith({
      contentVersion: 'v4',
      answers: [
        {
          questionId: 'TQ-01',
          responseId: 'TQ-01-R01',
        },
      ],
    });
    expect(readTestResult()).toEqual(mockTestResult);
    expect(screen.getByText('결과 화면')).toBeTruthy();
  });

  it('버전 충돌이면 답변을 버리고 최신 콘텐츠의 시작 화면으로 복귀한다', async () => {
    const singleQuestionContent = {
      ...mockTestContent,
      questions: [mockTestContent.questions[0]!],
    };
    getTestContentMock.mockResolvedValue(singleQuestionContent);
    submitTestAnswersMock.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'TEST_CONTENT_VERSION_MISMATCH',
        message: '테스트가 업데이트되었습니다. 처음부터 다시 진행해 주세요.',
      }),
    );
    setup();

    fireEvent.click(
      await screen.findByRole('button', { name: '테스트 시작하기' }),
    );
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole('radio', {
        name: singleQuestionContent.questions[0].responses[0]!.text,
      }),
    );
    await act(async () => vi.advanceTimersByTimeAsync(240));
    await act(async () => Promise.resolve());

    expect(getTestContentMock).toHaveBeenCalledTimes(2);
    expect(
      screen.getByText(
        '테스트가 업데이트되었습니다. 처음부터 다시 진행해 주세요.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '테스트 시작하기' }),
    ).toBeTruthy();
  });
});
