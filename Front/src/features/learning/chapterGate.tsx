import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { useLearningStatus } from './LearningStatusProvider';
import type { LearningStatus } from './types';

/**
 * 서버 학습 상태로 Chapter 진입을 막는 공용 가드.
 * 통과하면 null, 아니면 그 자리에서 그릴 화면(로딩·오류·홈 이동)을 돌려준다.
 * 훅이라 페이지의 다른 훅 뒤, 첫 return 앞에서 부른다.
 */
export function useChapterGate(
  allow: (status: LearningStatus) => boolean,
  enabled = true,
): ReactNode | null {
  const { status, loading, error, refresh } = useLearningStatus();
  if (!enabled) return null;
  if (loading)
    return (
      <div className="py-20 text-center" role="status">
        <Spinner label="학습 상태 확인 중" className="mx-auto" />
      </div>
    );
  if (error)
    return (
      <ErrorState
        title="학습 상태를 불러오지 못했어요"
        description={error}
        action={<Button onClick={refresh}>다시 시도</Button>}
      />
    );
  // 상태가 없거나(비로그인) 조건에 맞지 않으면 홈으로 되돌린다.
  if (!status || !allow(status)) return <Navigate to="/home" replace />;
  return null;
}
