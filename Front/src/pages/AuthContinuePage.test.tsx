// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { diagnosisSignupState } from '@/features/diagnosis/signupIntent';
import AuthContinuePage from '@/pages/AuthContinuePage';

const completeMock = vi.hoisted(() => vi.fn());

vi.mock('@/features/learning/LearningStatusProvider', () => ({
  useLearningStatus: () => ({ complete: completeMock }),
}));

function setup(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/auth/continue', state }]}>
      <Routes>
        <Route path="/auth/continue" element={<AuthContinuePage />} />
        <Route path="/home" element={<p>홈 화면</p>} />
        <Route path="/learning" element={<p>학습 메인</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => completeMock.mockResolvedValue(undefined));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AuthContinuePage', () => {
  it('오답 사용자는 학습 메인 페이지로 이동한다', async () => {
    setup(diagnosisSignupState({ action: 'START_LEARNING' }));

    expect(await screen.findByText('학습 메인')).toBeTruthy();
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('4/4 사용자는 Chapter 1 수료와 상태 갱신 후 홈으로 이동한다', async () => {
    setup(diagnosisSignupState({ action: 'COMPLETE_CHAPTER_1' }));

    expect(await screen.findByText('홈 화면')).toBeTruthy();
    expect(completeMock).toHaveBeenCalledWith(1);
  });

  it('임시 작업이 없으면 수료 처리 없이 홈으로 이동한다', async () => {
    setup();

    expect(await screen.findByText('홈 화면')).toBeTruthy();
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('수료 처리 실패 후 다시 시도할 수 있다', async () => {
    completeMock
      .mockRejectedValueOnce(new Error('일시적인 오류'))
      .mockResolvedValueOnce(undefined);
    setup(diagnosisSignupState({ action: 'COMPLETE_CHAPTER_1' }));

    expect(
      await screen.findByRole('heading', {
        name: '회원가입은 완료됐지만 수료를 저장하지 못했어요',
      }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(await screen.findByText('홈 화면')).toBeTruthy();
    expect(completeMock).toHaveBeenCalledTimes(2);
  });
});
