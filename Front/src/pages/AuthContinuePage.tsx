import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import {
  consumeTestResult,
  readTestResult,
} from '@/features/diagnosis/resultSession';
import { readDiagnosisSignupIntent } from '@/features/diagnosis/signupIntent';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';

function ChapterOneCompletion() {
  const navigate = useNavigate();
  const { complete } = useLearningStatus();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const startedAttempt = useRef(-1);

  useEffect(() => {
    if (startedAttempt.current === attempt) return;
    startedAttempt.current = attempt;
    let cancelled = false;
    setError(null);

    complete(1).then(
      () => {
        // 이 결과로는 다시 건너뛸 수 없게 한다. 뒤로 가서 다른 계정을 만들어도 마찬가지다.
        consumeTestResult();
        if (!cancelled) void navigate('/home', { replace: true });
      },
      (reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Chapter 1 수료를 저장하지 못했습니다.',
          );
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [attempt, complete, navigate]);

  if (error) {
    return (
      <ErrorState
        headingLevel={1}
        title="회원가입은 완료됐지만 수료를 저장하지 못했어요"
        description={`${error} 다시 시도하거나 홈에서 학습을 시작해 주세요.`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAttempt((value) => value + 1)}>
              다시 시도
            </Button>
            <Link
              to="/home"
              replace
              className={buttonClassName({ variant: 'secondary' })}
            >
              홈으로 이동
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Spinner size="lg" label="Chapter 1 수료 처리 중" />
      <div>
        <h1 className="text-title text-text-1">Chapter 2를 열고 있어요</h1>
        <p className="mt-2 text-body text-text-3">
          Chapter 1 수료 상태를 저장하고 있습니다.
        </p>
      </div>
    </div>
  );
}

export default function AuthContinuePage() {
  const { state } = useLocation();
  const intent = readDiagnosisSignupIntent(state);

  if (intent === null) return <Navigate to="/home" replace />;
  if (intent.action === 'START_LEARNING') {
    return <Navigate to="/learning" replace />;
  }
  /*
   * 건너뛰기는 주소의 state가 아니라 이 세션에 남은 만점 결과를 근거로 내준다.
   * state만 믿으면 history를 손으로 밀어 넣어 Chapter 1을 건너뛸 수 있다.
   * 프론트가 막을 수 있는 건 여기까지다. 수료 API 자체는 로그인만 하면 부를 수 있어,
   * 실제 강제는 서버가 진단을 채점하고 일회용 토큰을 내주는 쪽에서 이뤄져야 한다.
   */
  const earned = readTestResult();
  if (
    earned === null ||
    earned.knowledge.correctCount !== earned.knowledge.totalCount
  ) {
    return <Navigate to="/home" replace />;
  }

  return (
    <main className="page-container grid min-h-[calc(100svh-4rem)] place-items-center py-10">
      <ChapterOneCompletion />
    </main>
  );
}
