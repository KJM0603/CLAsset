import { useEffect, useSyncExternalStore, type RefObject } from 'react';

/** Tailwind `sm` 미만. 이 폭에서는 튜터 창이 화면 전체를 덮는 시트가 된다. */
const SHEET_QUERY = '(max-width: 639.98px)';

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const list = window.matchMedia(SHEET_QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

function isSheetScreen() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(SHEET_QUERY).matches
  );
}

/** 창에서 body까지 올라가며, 창을 담지 않은 형제 요소를 모은다. */
function siblingsOutside(node: HTMLElement) {
  const outside: HTMLElement[] = [];
  for (
    let current: HTMLElement | null = node;
    current && current !== document.body;
    current = current.parentElement
  ) {
    for (const sibling of current.parentElement?.children ?? []) {
      if (sibling !== current && sibling instanceof HTMLElement) {
        outside.push(sibling);
      }
    }
  }
  return outside;
}

/**
 * 화면을 덮는 시트로 열려 있는 동안만 모달처럼 굴게 한다. 뒤의 화면은 보이지 않으므로 `inert`로 막아
 * 키보드·스크린리더가 그쪽으로 새지 않게 하고, 뒤 화면의 스크롤도 잠근다. 넓은 화면의 패널은 비모달 그대로다.
 *
 * @returns 지금 모달로 열려 있는지. `aria-modal`에 쓴다.
 */
export function useSheetModal(
  windowRef: RefObject<HTMLElement | null>,
  open: boolean,
) {
  const sheet = useSyncExternalStore(subscribe, isSheetScreen, () => false);
  const modal = open && sheet;

  useEffect(() => {
    const node = windowRef.current;
    if (!modal || !node) return;
    // 이미 막혀 있던 요소는 닫을 때 풀지 않는다.
    const blocked = siblingsOutside(node).filter(
      (element) => !element.hasAttribute('inert'),
    );
    blocked.forEach((element) => element.setAttribute('inert', ''));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      blocked.forEach((element) => element.removeAttribute('inert'));
      document.body.style.overflow = previousOverflow;
    };
  }, [modal, windowRef]);

  return modal;
}
