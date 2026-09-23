// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IssueSelectionHint from './IssueSelectionHint';

afterEach(cleanup);

async function openHint() {
  await userEvent
    .setup()
    .hover(screen.getByRole('button', { name: '경제 이슈를 고른 기준' }));
}

it('기본 정책은 보도 규모 순서와 시장 급변 보도 제외를 설명한다', async () => {
  render(<IssueSelectionHint matchingPolicyVersion="SIZE_RANKED_V1" />);
  await openHint();

  expect(screen.getByText(/보도가 급증한 사건, 다룬 언론사가/)).toBeTruthy();
  expect(
    screen.getByText(/그래프가 이미 보여 주는 내용이라 빼요/),
  ).toBeTruthy();
});

it('옛 결과는 겹친 날짜 순서로 설명한다', async () => {
  render(<IssueSelectionHint matchingPolicyVersion="DATE_OVERLAP_V1" />);
  await openHint();

  expect(screen.getByText(/겹친 날이 긴 순서로 최대 3개/)).toBeTruthy();
  expect(screen.queryByText(/그래프가 이미 보여 주는 내용이라/)).toBeNull();
});
