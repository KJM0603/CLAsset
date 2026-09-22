// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { mockResultIssues } from '@/mocks/handlers/rehearsal';
import EventLayer, { type EventLayerProps } from './EventLayer';

afterEach(cleanup);

const intervalScope = mockResultInterpretation.intervals[0]!;
const issueInterval = mockResultIssues.intervals[0]!;
const CAPTION = '원인이라고 확인된 것은 아니에요.';

function renderLayer(overrides: Partial<EventLayerProps> = {}) {
  render(
    <MemoryRouter>
      <EventLayer
        scope={intervalScope}
        portfolioId={1}
        issues={mockResultIssues}
        issuesLoading={false}
        issuesError={null}
        issueDetailState={{ backTo: '/rehearsal/result/1' }}
        concepts={mockResultInterpretation.concepts}
        eventConceptLinks={mockResultInterpretation.eventConceptLinks}
        shownConceptIds={[]}
        {...overrides}
      />
    </MemoryRouter>,
  );
  const layer = screen.getByRole('region', { name: '출처로 확인한 사건' });
  // 어떤 상태든 원인 단정을 막는 고정 문구는 남는다.
  expect(within(layer).getByText(CAPTION)).toBeTruthy();
  return layer;
}

function withInterval(
  patch: Partial<ResultIssuesResponse['intervals'][number]>,
  coverage: Partial<ResultIssuesResponse['coverage']> = {},
): ResultIssuesResponse {
  return {
    ...mockResultIssues,
    coverage: { ...mockResultIssues.coverage, ...coverage },
    intervals: [{ ...issueInterval, ...patch }],
  };
}

it('날짜가 겹친 이슈를 제목, 첫 사실과 출처, 상세 링크로 보여준다', () => {
  const layer = renderLayer();

  expect(
    within(layer).getByRole('heading', { name: 'WHO의 코로나19 팬데믹 선언' }),
  ).toBeTruthy();
  expect(
    within(layer).getByText(
      '· 세계보건기구가 3월 11일 코로나19를 팬데믹으로 선언했다.',
    ),
  ).toBeTruthy();
  const source = within(layer).getByRole('link', { name: /공식 원문:/ });
  expect(source.getAttribute('href')).toContain('who.int');
  expect(source.getAttribute('rel')).toBe('noopener noreferrer');
  expect(
    within(layer)
      .getByRole('link', { name: 'WHO의 코로나19 팬데믹 선언 상세 보기' })
      .getAttribute('href'),
  ).toBe(
    '/rehearsal/result/1/issues/202003110001?issueDataVersion=fixture-handoff.v2',
  );
});

it('이슈가 있으면 * 와 macroVariable로 이은 개념을 보여주고 설명 층의 개념은 빼 둔다', () => {
  const layer = renderLayer({ shownConceptIds: ['C.CORRELATION_UNSTABLE'] });

  expect(within(layer).getByText('사건과 함께 읽을 개념')).toBeTruthy();
  expect(
    within(layer).getByRole('heading', {
      name: '날짜가 겹친 사건은 원인으로 확인된 것이 아니에요',
    }),
  ).toBeTruthy();
  expect(
    within(layer).queryByRole('heading', {
      name: '자산의 관계는 항상 같지 않아요',
    }),
  ).toBeNull();
  cleanup();

  expect(
    within(renderLayer()).getByRole('heading', {
      name: '자산의 관계는 항상 같지 않아요',
    }),
  ).toBeTruthy();
});

it.each([
  [
    '불러오는 중',
    { issues: null, issuesLoading: true },
    '경제 이슈를 불러오고 있어요.',
  ],
  [
    '조회 오류',
    { issues: null, issuesError: '서버에 연결할 수 없습니다.' },
    '경제 이슈를 불러오지 못했어요. 아래 경제 이슈에서 다시 시도해 주세요.',
  ],
  [
    '자료 준비 중',
    {
      issues: {
        ...mockResultIssues,
        dataStatus: 'NOT_AVAILABLE' as const,
        intervals: [],
      },
    },
    '경제 이슈 자료를 준비하고 있어요. 계산으로 확인한 사실과 가능한 설명은 그대로 볼 수 있어요.',
  ],
  [
    '제공 범위 밖',
    {
      issues: withInterval(
        { coverageStatus: 'OUT_OF_RANGE', issues: [] },
        { startDate: '2024-11-25', endDate: '2024-12-08' },
      ),
    },
    '경제 이슈는 2024.11.25 ~ 2024.12.08 자료만 있어요. 이 구간은 그 범위 밖이에요.',
  ],
  [
    '겹치는 이슈 없음',
    { issues: withInterval({ issues: [] }) },
    '이 구간과 날짜가 겹치는 게시 이슈가 없어요.',
  ],
  [
    '응답에 구간 없음',
    { issues: { ...mockResultIssues, intervals: [] } },
    '이 구간과 날짜가 겹치는 게시 이슈가 없어요.',
  ],
  [
    '전체 기간',
    { scope: mockResultInterpretation.overview },
    '사건은 구간마다 날짜가 겹친 경제 이슈로 보여줘요. 위에서 구간을 골라 보세요.',
  ],
] satisfies Array<[string, Partial<EventLayerProps>, string]>)(
  '%s 상태를 사건 층 안에서만 안내한다',
  (_state, overrides, message) => {
    const layer = renderLayer(overrides);

    expect(within(layer).getByText(message)).toBeTruthy();
    expect(within(layer).queryByRole('link')).toBeNull();
    expect(within(layer).queryByText('사건과 함께 읽을 개념')).toBeNull();
  },
);

it('일부 날짜만 제공되는 구간은 안내와 함께 이슈를 보여준다', () => {
  const layer = renderLayer({
    issues: withInterval({ coverageStatus: 'PARTIAL' }),
  });

  expect(
    within(layer).getByText('이 구간은 일부 날짜의 경제 이슈만 제공돼요.'),
  ).toBeTruthy();
  expect(
    within(layer).getByRole('heading', { name: 'WHO의 코로나19 팬데믹 선언' }),
  ).toBeTruthy();
});

it('제공 범위 날짜가 없으면 날짜 없이 범위 밖이라고만 안내한다', () => {
  const layer = renderLayer({
    issues: withInterval(
      { coverageStatus: 'OUT_OF_RANGE', issues: [] },
      { startDate: null, endDate: null },
    ),
  });

  expect(
    within(layer).getByText('이 구간은 경제 이슈 제공 범위 밖이에요.'),
  ).toBeTruthy();
});
