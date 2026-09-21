// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AssetPickerDialog from './AssetPickerDialog';

const items = [
  { code: '000020', name: '동화약품' },
  { code: '000040', name: 'KR모터스' },
  { code: '000050', name: '경방' },
];

afterEach(cleanup);

function setup(selectedCodes: string[] = []) {
  const onConfirm = vi.fn();
  render(
    <AssetPickerDialog
      type="STOCK"
      items={items}
      selectedCodes={selectedCodes}
      onClose={vi.fn()}
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

it('고른 종목을 따로 보여주고 목록을 뒤지지 않고 해제할 수 있다', async () => {
  const user = userEvent.setup();
  const onConfirm = setup(['000020']);

  expect(screen.getByText('고른 단일종목 1개')).toBeTruthy();

  await user.click(screen.getByRole('checkbox', { name: /경방/ }));
  expect(screen.getByText('고른 단일종목 2개')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '동화약품 선택 해제' }));
  expect(screen.getByText('고른 단일종목 1개')).toBeTruthy();
  expect(
    (screen.getByRole('checkbox', { name: /동화약품/ }) as HTMLInputElement)
      .checked,
  ).toBe(false);

  await user.click(screen.getByRole('button', { name: '선택 완료' }));
  expect(onConfirm).toHaveBeenCalledWith(['000050']);
});

it('아무것도 고르지 않았으면 빈 안내를 보여준다', () => {
  setup();

  expect(screen.getByText('고른 단일종목 0개')).toBeTruthy();
  expect(screen.getByText(/아직 고른 종목이 없어요/)).toBeTruthy();
});
