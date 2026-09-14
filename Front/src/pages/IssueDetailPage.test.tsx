// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import IssueDetailPage from './IssueDetailPage';
import { ApiError } from '@/api/client';
import { getIssueDetail } from '@/features/rehearsal/api';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import type { IssueDetailResponse } from '@/features/rehearsal/types';

vi.mock('@/features/rehearsal/api');

const matched = mockResultIssues.intervals[0]!.issues[0]!;
const detail: IssueDetailResponse = {
  issueDataVersion: 'fixture-handoff.v2',
  issueId: matched.issueId,
  title: matched.title,
  eventType: matched.eventType,
  eventStartDate: matched.eventStartDate,
  eventEndDate: matched.eventEndDate,
  eventScope: matched.eventScope,
  confirmedFacts: matched.confirmedFacts,
  factSourceLinks: matched.factSourceLinks,
  macroVariables: matched.macroVariables,
  affectedIndustries: matched.affectedIndustries,
  relatedAssets: matched.relatedAssets,
  possibleImpactPaths: matched.possibleImpactPaths,
  uncertainties: matched.uncertainties,
  verification: matched.verification,
};
const execution = { portfolioId: 1 };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderPage(
  path = '/rehearsal/result/1/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  state: unknown = { execution },
) {
  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: path.split('?')[0],
          search: path.includes('?') ? `?${path.split('?')[1]}` : '',
          state,
        },
      ]}
    >
      <Routes>
        <Route
          path="/rehearsal/result/:portfolioId/issues/:issueId"
          element={<IssueDetailPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

it('7.5 응답의 버전을 고정해 상세를 조회하고 공개 필드를 표시한다', async () => {
  vi.mocked(getIssueDetail).mockResolvedValue(detail);
  renderPage();

  expect(await screen.findByText('WHO의 코로나19 팬데믹 선언')).toBeTruthy();
  expect(getIssueDetail).toHaveBeenCalledWith(
    202003110001,
    'fixture-handoff.v2',
    expect.any(AbortSignal),
  );
  expect(screen.getByText('경제 진행 사건')).toBeTruthy();
  expect(screen.getByText('여러 날 진행')).toBeTruthy();
  expect(screen.getByText('위험 회피')).toBeTruthy();
  expect(screen.getByText('항공')).toBeTruthy();
  expect(screen.getByText('금')).toBeTruthy();
  expect(screen.getByText(/원인을 단정하지 않아요/)).toBeTruthy();
  expect(screen.getByText(/fixture-handoff\.v2/)).toBeTruthy();
  expect(screen.getByText(/의미 검수 통과/)).toBeTruthy();
  expect(screen.queryByText(/순위/)).toBeNull();
  const source = screen.getByRole('link', { name: /공식 원문:/ });
  expect(source.getAttribute('href')).toContain('who.int');
  expect(source.getAttribute('target')).toBe('_blank');
  expect(source.getAttribute('rel')).toBe('noopener noreferrer');

  const back = screen.getByRole('link', { name: '결과로 돌아가기' });
  expect(back.getAttribute('href')).toBe('/rehearsal/result/1');
});

it('버전에 이슈가 없으면 404 코드에 맞는 문구를 보여준다', async () => {
  vi.mocked(getIssueDetail).mockRejectedValue(
    new ApiError({
      status: 404,
      code: 'ISSUE_NOT_FOUND',
      message: '경제 이슈를 찾을 수 없습니다.',
    }),
  );
  renderPage();

  expect(
    await screen.findByText(
      '이 데이터셋 버전에서 해당 경제 이슈를 찾을 수 없어요.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeTruthy();
});

it('이슈 식별자가 잘못되면 조회하지 않고 안내한다', () => {
  renderPage('/rehearsal/result/1/issues/abc');

  expect(screen.getByText('확인할 경제 이슈가 없어요')).toBeTruthy();
  expect(getIssueDetail).not.toHaveBeenCalled();
});

it('학습 결과에서 들어왔으면 결과로 돌아가기가 학습 결과 경로를 가리킨다', () => {
  vi.mocked(getIssueDetail).mockResolvedValue(detail);
  renderPage(undefined, {
    execution,
    backTo: '/learning/chapters/3/result/1',
  });

  expect(
    screen.getByRole('link', { name: '결과로 돌아가기' }).getAttribute('href'),
  ).toBe('/learning/chapters/3/result/1');
});
