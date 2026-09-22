import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

/**
 * 팝업 안에서 초점을 받을 수 있는 것들.
 * 버튼만 세면 종목 검색창이나 전략 이름 칸 같은 입력칸을 건너뛰어 오히려 닿을 수 없게 된다.
 */
const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * 선택자에 걸려도 실제로는 초점이 가지 않는 것들을 걸러 낸다.
 * ApexCharts는 차트 svg에 tabindex="0"을 붙이고 DonutChart가 그 영역을 inert로 빼 두는데,
 * 그대로 세면 초점이 갈 수 없는 자리를 목록의 끝으로 잡아 Tab 순환이 끊긴다.
 */
function focusableIn(root: HTMLElement | null) {
  return Array.from(
    root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
  ).filter((element) => !element.closest('[inert], [aria-hidden="true"]'));
}

/**
 * aria-modal 팝업이 지켜야 하는 것들. 돌려주는 ref와 onKeyDown을 팝업 요소에 그대로 건다.
 *
 * - 열려 있는 동안 배경이 스크롤되지 않게 막는다. 가로 밀림은 tokens의 scrollbar-gutter가 이미 막는다
 * - 열 때 팝업 안으로 초점을 넣고, 닫을 때 열기 전 자리로 돌려준다
 * - Escape로 닫는다. 저장·삭제 중처럼 닫히면 안 되는 상태는 onClose에서 막는다
 * - Tab이 팝업 밖으로 새지 않게 양 끝을 잇는다
 */
export default function useModalDialog<T extends HTMLElement>(
  onClose: () => void,
) {
  const ref = useRef<T>(null);
  /*
   * 팝업을 열기 직전에 보던 자리. effect가 아니라 첫 렌더에서 잡아야 한다.
   * autoFocus는 React가 DOM을 붙이는 커밋 단계에 먼저 걸리므로, effect까지 미루면
   * 직전 자리로 팝업 안의 입력칸을 기억한다. 닫을 때 그 칸은 이미 사라져 초점이 body로 떨어진다.
   */
  const [previousFocus] = useState(
    () => document.activeElement as HTMLElement | null,
  );

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;
    // 여백은 따로 메우지 않는다. globals.css의 scrollbar-gutter: stable이 자리를 늘 비워 둬서
    // 여기서 또 채우면 고정폭 스크롤막대를 쓰는 환경에서 팝업을 열 때 화면이 그만큼 밀린다.
    document.body.style.overflow = 'hidden';
    // autoFocus로 이미 팝업 안에 초점이 있으면 두고 본다. 검색창 대신 닫기 버튼을 잡으면 손해다.
    if (dialog && !dialog.contains(document.activeElement)) {
      focusableIn(dialog)[0]?.focus();
    }
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
    // previousFocus는 첫 렌더에 한 번 잡고 바뀌지 않아 effect가 다시 돌지 않는다.
  }, [previousFocus]);

  const onKeyDown = (event: KeyboardEvent<T>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = focusableIn(ref.current);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return { ref, onKeyDown };
}
