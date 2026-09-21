import { useCallback, useMemo, useState } from 'react';

/** 결과 화면이 들고 있는 튜터 채팅 창 상태. 해석 섹션과 런처가 같은 창을 연다. */
export interface TutorWindowControls {
  open: boolean;
  /** 채팅 창에서 보고 있는 범위(`P`, `I1`~`I3`). 한 번도 열지 않았으면 null이다. */
  scopeId: string | null;
  /** 열어 달라는 요청마다 하나씩 오른다. 이미 열린 창도 다시 요청받으면 창 안으로 포커스를 옮긴다. */
  focusSeq: number;
  openAt: (scopeId: string) => void;
  close: () => void;
  selectScope: (scopeId: string) => void;
}

export function useTutorWindow(): TutorWindowControls {
  const [open, setOpen] = useState(false);
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);

  const openAt = useCallback((nextScopeId: string) => {
    setScopeId(nextScopeId);
    setOpen(true);
    setFocusSeq((value) => value + 1);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  return useMemo(
    () => ({
      open,
      scopeId,
      focusSeq,
      openAt,
      close,
      selectScope: setScopeId,
    }),
    [open, scopeId, focusSeq, openAt, close],
  );
}
