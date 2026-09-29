// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearAuthSession, saveAuthSession } from '@/features/auth/session';
import {
  consumeTestResult,
  readTestResult,
  writeTestResult,
} from '@/features/diagnosis/resultSession';
import { readDiagnosisSignupIntent } from '@/features/diagnosis/signupIntent';
import type {
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';
import { mockTestResult } from '@/mocks/data/test';
import DiagnosisResultPage from '@/pages/DiagnosisResultPage';

const tendencyNames: Record<TendencyType, string> = {
  CONSERVATIVE: '안정추구형 거북이',
  MODERATE: '위험중립형 햄스터',
  GROWTH: '적극투자형 유인원',
  AGGRESSIVE: '공격투자형 황소',
};

function resultFor(
  type: TendencyType,
  correctCount: number,
): TestResultResponse {
  return {
    ...mockTestResult,
    tendency: {
      ...mockTestResult.tendency,
      type,
      name: tendencyNames[type],
    },
    knowledge: { ...mockTestResult.knowledge, correctCount },
    unfamiliarConcepts:
      correctCount === 4 ? [] : mockTestResult.unfamiliarConcepts,
  };
}

function SignupProbe() {
  const { state } = useLocation();
  return (
    <p>
      회원가입 작업:
      {readDiagnosisSignupIntent(state)?.action ?? '없음'}
    </p>
  );
}

function setup(result?: unknown) {
  return render(
    <MemoryRouter
      initialEntries={[
        result === undefined
          ? '/diagnosis/result'
          : { pathname: '/diagnosis/result', state: result },
      ]}
    >
      <AuthProvider>
        <Routes>
          <Route path="/diagnosis/result" element={<DiagnosisResultPage />} />
          <Route path="/diagnosis" element={<p>테스트 시작 화면</p>} />
          <Route path="/signup" element={<SignupProbe />} />
          <Route path="/auth/continue" element={<SignupProbe />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearAuthSession();
  window.sessionStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  clearAuthSession();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('DiagnosisResultPage', () => {
  it.each([
    ['GROWTH', 2, 'ape-unfamiliar'],
    ['GROWTH', 3, 'ape-familiar'],
    ['MODERATE', 0, 'hamster-unfamiliar'],
    ['MODERATE', 4, 'hamster-familiar'],
    ['AGGRESSIVE', 1, 'bull-unfamiliar'],
    ['AGGRESSIVE', 3, 'bull-familiar'],
    ['CONSERVATIVE', 2, 'turtle-unfamiliar'],
    ['CONSERVATIVE', 4, 'turtle-familiar'],
  ] as const)(
    '%s와 정답 %s개 조합에 맞는 결과 이미지를 표시한다',
    (type, correctCount, stem) => {
      setup(resultFor(type, correctCount));

      const image = screen.getByRole('img', {
        name: new RegExp(tendencyNames[type]),
      });
      // 파일명에 폭이 붙으므로 확장자까지 묶어 비교하지 않는다. 어떤 캐릭터인지만 본다.
      expect(image.getAttribute('src')).toContain(stem);
      // 폭 후보와 표시 폭이 빠지면 늘 가장 큰 파일을 받는다. 변환만으로 통과시키지 않는다.
      expect(image.getAttribute('srcset')).toMatch(/\d+w/);
      expect(image.getAttribute('sizes')).toBeTruthy();
    },
  );

  it('성향, 여정, 문제 수만큼의 지식 결과 칸과 학습 안내를 표시한다', () => {
    setup(mockTestResult);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '위험중립형 햄스터',
      }),
    ).toBeTruthy();
    expect(screen.getByText(mockTestResult.tendency.description)).toBeTruthy();
    for (const summary of mockTestResult.journeySummaries) {
      expect(screen.getByText(summary.text)).toBeTruthy();
    }
    expect(screen.getByText('2 / 4개 익숙해요')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '4칸 중 2칸',
    );
    expect(document.body.textContent).toContain(
      '실제 투자 적합성 진단이나 상품 추천이 아닙니다.',
    );
  });

  it.each([0, 1, 4])(
    '%i개를 맞히면 4칸 중 그 개수만큼만 채운다',
    (correctCount) => {
      setup(resultFor('MODERATE', correctCount));

      const meter = screen.getByRole('progressbar');
      expect(meter.getAttribute('aria-valuetext')).toBe(
        `4칸 중 ${correctCount}칸`,
      );
      expect(meter.children).toHaveLength(4);
      expect(meter.querySelectorAll('.bg-primary')).toHaveLength(correctCount);
    },
  );

  it('오답이 있으면 회원가입 후 Chapter 1 학습 작업을 전달한다', () => {
    setup(mockTestResult);

    fireEvent.click(screen.getByRole('link', { name: '가입 후 학습하기' }));
    expect(screen.getByText('회원가입 작업:START_LEARNING')).toBeTruthy();
  });

  it('4문항을 모두 맞히면 회원가입 후 Chapter 1 수료 작업을 전달한다', () => {
    setup(resultFor('MODERATE', 4));

    expect(
      screen.getByText('이번에 다룬 네 가지 내용이 모두 익숙해요.'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('link', { name: '회원가입하고 시작하기' }),
    );
    expect(screen.getByText('회원가입 작업:COMPLETE_CHAPTER_1')).toBeTruthy();
  });

  /*
   * 결과는 테스트를 끝낸 이동으로만 열린다. 저장값이 남아 있어도 주소만으로는 열리지 않는다.
   * 새로고침은 history state가 살아남아 state 있는 진입이 되므로 위 케이스들이 덮는다.
   */
  it('주소로 바로 들어오면 저장값이 있어도 테스트 시작 화면으로 보낸다', () => {
    writeTestResult(mockTestResult);
    setup();

    expect(screen.getByText('테스트 시작 화면')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('다 쓴 결과는 뒤로 가기로 되살아나도 보여 주지 않는다', () => {
    // 뒤로 가기로 돌아온 history state에는 결과가 그대로 남아 있다.
    const fullScore = resultFor('MODERATE', 4);
    writeTestResult(fullScore);
    consumeTestResult();
    setup(fullScore);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '확인할 테스트 결과가 없어요',
      }),
    ).toBeTruthy();
    // 되살려 저장하지도 않는다.
    expect(readTestResult()).toBeNull();
  });

  it('다시 하기를 선택하면 저장 결과를 삭제한다', () => {
    writeTestResult(mockTestResult);
    setup(mockTestResult);

    fireEvent.click(screen.getByRole('link', { name: '다시 하기' }));
    expect(readTestResult()).toBeNull();
    expect(screen.getByText('테스트 시작 화면')).toBeTruthy();
  });

  it('로그인 사용자는 회원가입 없이 인증 후 처리 화면으로 이동한다', () => {
    saveAuthSession({ userId: 1, nickname: '회원', accessToken: 'token' });
    setup(mockTestResult);

    fireEvent.click(screen.getByRole('link', { name: '학습 시작하기' }));
    expect(screen.getByText('회원가입 작업:START_LEARNING')).toBeTruthy();
  });

  it('지원하지 않는 결과 상태는 다시 테스트하도록 안내한다', () => {
    setup({
      ...mockTestResult,
      tendency: { ...mockTestResult.tendency, type: 'UNKNOWN' },
    });

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '테스트 결과를 표시하지 못했어요',
      }),
    ).toBeTruthy();
  });
});
