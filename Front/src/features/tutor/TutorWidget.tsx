import { useEffect, useRef, useState } from 'react';
import type { ResultInterpretationResponse } from '@/features/interpretation/types';
import type { ResultInterpretationState } from '@/features/interpretation/useResultInterpretation';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import TutorLauncher from './TutorLauncher';
import TutorWindow from './TutorWindow';
import type { TutorWindowControls } from './useTutorWindow';

interface TutorWidgetProps {
  /** 결과 화면이 한 번 조회한 해석 상태. 해석 섹션과 같은 값을 쓴다. */
  state: ResultInterpretationState;
  tutor: TutorWindowControls;
  /** 런처로 처음 열 때 보여줄 범위. 해석 섹션에서 보고 있는 범위를 넘긴다. */
  fallbackScopeId: string;
  portfolioId: number;
  issues: ResultIssuesResponse | null;
}

type AvailableTutorProps = Omit<TutorWidgetProps, 'state'> & {
  data: ResultInterpretationResponse;
};

function AvailableTutor({
  data,
  tutor,
  fallbackScopeId,
  portfolioId,
  issues,
}: AvailableTutorProps) {
  const launcher = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  // 창은 처음 열 때 만들고, 그 뒤로는 닫아도 숨기기만 해서 대화를 지킨다.
  const [everOpened, setEverOpened] = useState(tutor.open);
  if (tutor.open && !everOpened) setEverOpened(true);

  // 창을 닫으면 다시 나타난 런처로 포커스를 돌려놓는다.
  useEffect(() => {
    if (wasOpen.current && !tutor.open) launcher.current?.focus();
    wasOpen.current = tutor.open;
  }, [tutor.open]);

  const scopeId = tutor.scopeId ?? fallbackScopeId;
  return (
    <>
      {!tutor.open && (
        <TutorLauncher
          ref={launcher}
          // 한 번 열어 본 뒤에는 안내가 필요 없다.
          hintVisible={!hintDismissed && !everOpened}
          onOpen={() => tutor.openAt(scopeId)}
          onDismissHint={() => setHintDismissed(true)}
        />
      )}
      {everOpened && (
        <TutorWindow
          open={tutor.open}
          scopeId={scopeId}
          focusSeq={tutor.focusSeq}
          portfolioId={portfolioId}
          data={data}
          issues={issues}
          onSelectScope={tutor.selectScope}
          onClose={tutor.close}
        />
      )}
    </>
  );
}

/**
 * 결과 화면의 떠 있는 AI 튜터(런처 + 채팅 창). 해석을 받았고 튜터를 쓸 수 있을 때만 보인다.
 * 해석 조회가 진행 중이거나 실패했으면 아무것도 그리지 않는다.
 */
export default function TutorWidget({ state, ...rest }: TutorWidgetProps) {
  if (state.status !== 'success' || !state.data.capabilities.tutorAvailable) {
    return null;
  }
  return <AvailableTutor {...rest} data={state.data} />;
}
