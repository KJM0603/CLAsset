// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import useModalDialog from './useModalDialog';

afterEach(cleanup);

/**
 * 입력칸을 마지막에 둔다. 버튼만 챙기는 구현이면 여기서 Tab이 새 나간다.
 * 그 뒤의 inert 블록은 DonutChart를 흉내 낸 것이다.
 * ApexCharts가 붙이는 tabindex="0"을 그대로 세면 초점이 갈 수 없는 자리가 목록의 끝이 된다.
 */
function Dialog({ onClose }: { onClose: () => void }) {
  const { ref, onKeyDown } = useModalDialog<HTMLDivElement>(onClose);
  return (
    <div ref={ref} onKeyDown={onKeyDown} role="dialog" aria-modal="true">
      <button type="button">닫기</button>
      <button type="button">확인</button>
      <input aria-label="검색" />
      <div inert aria-hidden="true">
        <span tabIndex={0} data-testid="chart-slice" />
      </div>
    </div>
  );
}

it('열면 팝업 안 첫 항목으로 초점을 넣고 배경 스크롤을 막는다', () => {
  const { unmount } = render(<Dialog onClose={() => {}} />);

  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: '닫기' }),
  );
  expect(document.body.style.overflow).toBe('hidden');

  unmount();
  expect(document.body.style.overflow).toBe('');
});

it('Escape를 누르면 닫는다', () => {
  const onClose = vi.fn();
  render(<Dialog onClose={onClose} />);

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

  expect(onClose).toHaveBeenCalledTimes(1);
});

it('Tab이 팝업 밖으로 새지 않고 양 끝을 잇는다', () => {
  render(<Dialog onClose={() => {}} />);
  const dialog = screen.getByRole('dialog');
  const first = screen.getByRole('button', { name: '닫기' });
  const last = screen.getByRole('textbox', { name: '검색' });

  // 초점이 갈 수 있는 마지막은 입력칸이다. 그 뒤 inert 차트 조각은 끝으로 치지 않는다.
  last.focus();
  fireEvent.keyDown(dialog, { key: 'Tab' });
  expect(document.activeElement).toBe(first);

  fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
});

/** 종목 고르기·삭제 확인처럼 안쪽이 autoFocus를 쓰는 팝업. */
function AutoFocusDialog({ onClose }: { onClose: () => void }) {
  const { ref, onKeyDown } = useModalDialog<HTMLDivElement>(onClose);
  return (
    <div ref={ref} onKeyDown={onKeyDown} role="dialog" aria-modal="true">
      <button type="button">닫기</button>
      <input autoFocus aria-label="검색" />
    </div>
  );
}

it('안쪽이 autoFocus를 쓰면 그 초점을 뺏지 않는다', () => {
  render(<AutoFocusDialog onClose={() => {}} />);

  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: '검색' }),
  );
});

it('autoFocus를 쓰는 팝업도 닫으면 열기 전 자리로 초점을 돌려준다', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          팝업 열기
        </button>
        {open && <AutoFocusDialog onClose={() => setOpen(false)} />}
      </>
    );
  }
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: '팝업 열기' });

  trigger.focus();
  fireEvent.click(trigger);
  // autoFocus가 먼저 걸린다. 여기서 직전 자리를 잡으면 사라질 입력칸을 기억하게 된다.
  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: '검색' }),
  );

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
});

it('닫으면 팝업을 열기 전에 보던 자리로 초점을 돌려준다', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          팝업 열기
        </button>
        {open && <Dialog onClose={() => setOpen(false)} />}
      </>
    );
  }
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: '팝업 열기' });

  trigger.focus();
  fireEvent.click(trigger);
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: '닫기' }),
  );

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
});
