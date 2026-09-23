// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import CalculationPolicyNotice from './CalculationPolicyNotice';

afterEach(cleanup);

it.each([
  undefined,
  null,
  { id: 'future', status: 'UNKNOWN' as const, details: [], limit: 'unknown' },
])('missing or unknown metadata never uses the current policy', (policy) => {
  render(<CalculationPolicyNotice policy={policy} />);
  expect(screen.getByText('계산 기준 · 확인 필요')).toBeTruthy();
  expect(screen.getByText(/반영 여부를 단정할 수 없어요/)).toBeTruthy();
});

it('renders the recorded engine policy and its input-data limit together', () => {
  render(
    <CalculationPolicyNotice
      policy={{
        id: 'server-recorded',
        status: 'RECORDED',
        details: ['수수료·세금을 별도로 차감하지 않아요.'],
        limit: '입력 가격에 이미 반영됐는지는 별도 확인이 필요해요.',
      }}
    />,
  );
  expect(screen.getByText('계산 기준 · 기록됨')).toBeTruthy();
  expect(screen.getByText(/별도로 차감하지/)).toBeTruthy();
  expect(screen.getByText(/입력 가격에 이미 반영/)).toBeTruthy();
});
