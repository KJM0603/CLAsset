// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router';
import ScrollToTop from './ScrollToTop';

let scrollTo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  scrollTo.mockRestore();
  cleanup();
});

function Harness() {
  const navigate = useNavigate();
  return (
    <>
      <ScrollToTop />
      <button type="button" onClick={() => void navigate('/next')}>
        다른 화면으로
      </button>
      <button type="button" onClick={() => void navigate('/next#section')}>
        같은 화면 안에서
      </button>
      <button type="button" onClick={() => void navigate(-1)}>
        뒤로
      </button>
    </>
  );
}

const open = () => render(<MemoryRouter>{<Harness />}</MemoryRouter>);

it('경로가 바뀌면 맨 위로 되돌린다', async () => {
  const user = userEvent.setup();
  open();
  // 첫 화면은 브라우저가 이미 맨 위에서 연다.
  expect(scrollTo).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: '다른 화면으로' }));

  // globals.css가 scroll-behavior: smooth라 instant를 빼면 이동할 때마다 스크롤이 흐른다.
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
});

it('경로가 그대로면 움직이지 않는다', async () => {
  const user = userEvent.setup();
  open();
  await user.click(screen.getByRole('button', { name: '다른 화면으로' }));
  scrollTo.mockClear();

  // 랜딩의 #lab 같은 같은 화면 안 이동. 여기서 맨 위로 튕기면 그 링크가 먹통이 된다.
  await user.click(screen.getByRole('button', { name: '같은 화면 안에서' }));

  expect(scrollTo).not.toHaveBeenCalled();
});

it('뒤로 가기는 건드리지 않는다', async () => {
  const user = userEvent.setup();
  open();
  await user.click(screen.getByRole('button', { name: '다른 화면으로' }));
  scrollTo.mockClear();

  await user.click(screen.getByRole('button', { name: '뒤로' }));

  // 보던 자리로 돌아왔는데 맨 위로 튕기면 고치려던 불편이 반대로 생긴다.
  expect(scrollTo).not.toHaveBeenCalled();
});
