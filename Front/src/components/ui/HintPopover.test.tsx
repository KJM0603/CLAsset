// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HintPopover from './HintPopover';

afterEach(cleanup);

const HINT = '당시에는 어느 배분이 이렇게 될지 알 수 없었습니다.';

function Section() {
  return (
    <div>
      <h2>
        같은 조건에서 다르게 나눴다면
        <HintPopover label="이 비교를 읽는 법">{HINT}</HintPopover>
      </h2>
      <button type="button">바깥 버튼</button>
    </div>
  );
}

const hintButton = () =>
  screen.getByRole('button', { name: '이 비교를 읽는 법' });

it('처음에는 설명을 감춰 둔다', () => {
  render(<Section />);

  expect(screen.queryByText(HINT)).toBeNull();
  expect(hintButton().getAttribute('aria-expanded')).toBe('false');
});

it('마우스를 올리면 펼치고 벗어나면 접는다', async () => {
  const user = userEvent.setup();
  render(<Section />);

  await user.hover(hintButton());
  expect(screen.getByText(HINT)).toBeTruthy();

  await user.unhover(hintButton());
  expect(screen.queryByText(HINT)).toBeNull();
});

/** 터치는 hover가 없다. 한 번 누르면 펼쳐야 하고, 누르는 순간 초점이 먼저 들어와도 닫히면 안 된다. */
it('터치로 누르면 펼치고 한 번 더 누르면 접는다', async () => {
  const user = userEvent.setup();
  render(<Section />);

  await user.pointer({ keys: '[TouchA]', target: hintButton() });
  expect(screen.getByText(HINT)).toBeTruthy();
  expect(hintButton().getAttribute('aria-expanded')).toBe('true');

  await user.pointer({ keys: '[TouchA]', target: hintButton() });
  expect(screen.queryByText(HINT)).toBeNull();
});

/** 마우스는 올린 것만으로 이미 열려 있다. 거기서 누른다고 닫히면 누른 사람이 놀란다. */
it('마우스로 눌러도 펼친 채로 둔다', async () => {
  const user = userEvent.setup();
  render(<Section />);

  await user.click(hintButton());
  expect(screen.getByText(HINT)).toBeTruthy();
});

it('키보드 초점이 오면 펼치고 Escape로 접는다', async () => {
  const user = userEvent.setup();
  render(<Section />);

  await user.tab();
  expect(hintButton()).toBe(document.activeElement);
  expect(screen.getByText(HINT)).toBeTruthy();

  await user.keyboard('{Escape}');
  expect(screen.queryByText(HINT)).toBeNull();
});

it('바깥을 누르면 접는다', async () => {
  const user = userEvent.setup();
  render(<Section />);

  await user.click(hintButton());
  expect(screen.getByText(HINT)).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '바깥 버튼' }));
  expect(screen.queryByText(HINT)).toBeNull();
});
