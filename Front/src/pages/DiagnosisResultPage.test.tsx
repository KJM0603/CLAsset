// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { clearAuthSession, saveAuthSession } from '@/features/auth/session';
import type {
  KnowledgeLevel,
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';
import { mockTestResult } from '@/mocks/data/test';
import DiagnosisResultPage from '@/pages/DiagnosisResultPage';

const tendencyNames: Record<TendencyType, string> = {
  TURTLE: '거북이',
  HAMSTER: '햄스터',
  APE: '유인원',
  BULL: '황소',
};

function resultFor(
  type: TendencyType,
  level: KnowledgeLevel,
): TestResultResponse {
  return {
    ...mockTestResult,
    tendency: {
      ...mockTestResult.tendency,
      type,
      name: tendencyNames[type],
    },
    knowledge: { ...mockTestResult.knowledge, level },
  };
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
        <DiagnosisResultPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => clearAuthSession());
afterEach(() => {
  cleanup();
  clearAuthSession();
});

describe('DiagnosisResultPage', () => {
  it.each([
    ['APE', 'LOW', 'ape-unfamiliar.png'],
    ['APE', 'MIDDLE', 'ape-familiar.png'],
    ['HAMSTER', 'LOW', 'hamster-unfamiliar.png'],
    ['HAMSTER', 'HIGH', 'hamster-familiar.png'],
    ['BULL', 'LOW', 'bull-unfamiliar.png'],
    ['BULL', 'HIGH', 'bull-familiar.png'],
    ['TURTLE', 'LOW', 'turtle-unfamiliar.png'],
    ['TURTLE', 'MIDDLE', 'turtle-familiar.png'],
  ] as const)(
    '%s와 %s 조합에 맞는 결과 이미지를 표시한다',
    (type, level, filename) => {
      setup(resultFor(type, level));

      const image = screen.getByRole('img', {
        name: new RegExp(tendencyNames[type]),
      });
      expect(image.getAttribute('src')).toContain(filename);
    },
  );

  it('API 문구, 지식 결과, 낯선 개념과 비회원 CTA를 표시한다', () => {
    setup(mockTestResult);

    expect(
      screen.getByRole('heading', { level: 1, name: '햄스터' }),
    ).toBeTruthy();
    expect(screen.getByText(mockTestResult.tendency.description)).toBeTruthy();
    expect(screen.getByText('절반쯤 익숙해요')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '4문항 중 2문항 정답',
    );
    expect(screen.getAllByText('가입 후 학습하기 →')).toHaveLength(2);
    expect(
      screen
        .getByRole('link', { name: '회원가입하고 시작하기' })
        .getAttribute('href'),
    ).toBe('/signup');
    expect(
      screen
        .getByRole('link', { name: '다시 테스트하기' })
        .getAttribute('href'),
    ).toBe('/diagnosis');
  });

  it('회원에게 개념별 학습 페이지와 Chapter 1 시작 경로를 제공한다', () => {
    saveAuthSession({ userId: 1, nickname: '회원', accessToken: 'token' });
    setup(mockTestResult);

    expect(
      screen
        .getByText('수익률과 최대 낙폭은 다른 얘기')
        .closest('a')
        ?.getAttribute('href'),
    ).toBe('/learning/chapters/1/C1-29');
    expect(
      screen.getByRole('link', { name: '학습 시작하기' }).getAttribute('href'),
    ).toBe('/learning/chapters/1/C1-01');
  });

  it('낯선 개념이 없으면 완료 안내를 표시한다', () => {
    setup({ ...mockTestResult, unfamiliarConcepts: [] });

    expect(
      screen.getByText('이번 테스트에서는 낯선 개념이 없었어요.'),
    ).toBeTruthy();
  });

  it('결과 없이 직접 접근하면 테스트 시작 경로를 제공한다', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '확인할 테스트 결과가 없어요',
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: '테스트 시작하기' })
        .getAttribute('href'),
    ).toBe('/diagnosis');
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
    expect(
      screen
        .getByRole('link', { name: '다시 테스트하기' })
        .getAttribute('href'),
    ).toBe('/diagnosis');
  });
});
