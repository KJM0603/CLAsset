import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';

import apeFamiliar from '@/assets/diagnosis/results/ape-familiar.png';
import apeUnfamiliar from '@/assets/diagnosis/results/ape-unfamiliar.png';
import bullFamiliar from '@/assets/diagnosis/results/bull-familiar.png';
import bullUnfamiliar from '@/assets/diagnosis/results/bull-unfamiliar.png';
import hamsterFamiliar from '@/assets/diagnosis/results/hamster-familiar.png';
import hamsterUnfamiliar from '@/assets/diagnosis/results/hamster-unfamiliar.png';
import turtleFamiliar from '@/assets/diagnosis/results/turtle-familiar.png';
import turtleUnfamiliar from '@/assets/diagnosis/results/turtle-unfamiliar.png';
import DiagnosisHeader from '@/components/layout/DiagnosisHeader';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  clearTestResult,
  isTestResultConsumed,
  isTestResultResponse,
  writeTestResult,
} from '@/features/diagnosis/resultSession';
import {
  diagnosisSignupState,
  type DiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';
import type {
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';

type KnowledgeVisual = 'unfamiliar' | 'familiar';

const resultImages: Record<TendencyType, Record<KnowledgeVisual, string>> = {
  CONSERVATIVE: { unfamiliar: turtleUnfamiliar, familiar: turtleFamiliar },
  MODERATE: { unfamiliar: hamsterUnfamiliar, familiar: hamsterFamiliar },
  GROWTH: { unfamiliar: apeUnfamiliar, familiar: apeFamiliar },
  AGGRESSIVE: { unfamiliar: bullUnfamiliar, familiar: bullFamiliar },
};

function ResultPageFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <DiagnosisHeader />
      <main className="page-container py-6">{children}</main>
    </>
  );
}

function visualFor(correctCount: number): KnowledgeVisual {
  return correctCount >= 3 ? 'familiar' : 'unfamiliar';
}

function knowledgeText(correctCount: number, totalCount: number) {
  return `${correctCount} / ${totalCount}개 익숙해요`;
}

function resolveRouteResult(state: unknown): TestResultResponse | null {
  return isTestResultResponse(state) ? state : null;
}

export default function DiagnosisResultPage() {
  const { state } = useLocation();
  const { session } = useAuth();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // 다 쓴 결과는 history state에 남아 있어도 다시 보여 주지 않는다. 다시 풀어야 한다.
  const [consumed] = useState(isTestResultConsumed);
  const result = consumed ? null : resolveRouteResult(state);

  // 가입 뒤 /auth/continue가 만점 여부를 저장값에서 확인하므로 이동으로 받은 결과를 남겨 둔다.
  useEffect(() => {
    if (result) writeTestResult(result);
  }, [result]);

  useEffect(() => {
    if (!result) return;
    window.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, [result]);

  /*
   * 결과는 테스트를 끝낸 이동으로만 열린다. 주소만 치고 들어오면 테스트로 돌려보낸다.
   * 새로고침은 history state가 그대로 남아 이 검사를 지나간다.
   */
  if (state === null) return <Navigate to="/diagnosis" replace />;

  // 다 쓴 결과는 잘못된 결과가 아니라 "없는" 결과로 다룬다.
  if (result === null && !consumed) {
    return (
      <ResultPageFrame>
        <ErrorState
          headingLevel={1}
          title="테스트 결과를 표시하지 못했어요"
          description="결과 정보가 올바르지 않아요. 테스트를 다시 진행해 주세요."
          action={
            <Link
              to="/diagnosis"
              onClick={clearTestResult}
              className={buttonClassName()}
            >
              다시 테스트하기
            </Link>
          }
        />
      </ResultPageFrame>
    );
  }

  if (result === null) {
    return (
      <ResultPageFrame>
        <EmptyState
          headingLevel={1}
          title="확인할 테스트 결과가 없어요"
          description="성향·지식 테스트를 완료하면 결과를 확인할 수 있어요."
          action={
            <Link to="/diagnosis" className={buttonClassName()}>
              테스트 시작하기
            </Link>
          }
        />
      </ResultPageFrame>
    );
  }

  const visual = visualFor(result.knowledge.correctCount);
  const imagePair = resultImages[result.tendency.type];
  const allCorrect =
    result.knowledge.correctCount === result.knowledge.totalCount;
  const activeMeterCount = Math.min(
    5,
    Math.max(1, result.knowledge.correctCount + 1),
  );
  const intent: DiagnosisSignupIntent = allCorrect
    ? { action: 'COMPLETE_CHAPTER_1' }
    : { action: 'START_LEARNING' };
  const actionPath = session ? '/auth/continue' : '/signup';
  const actionLabel = session
    ? allCorrect
      ? 'Chapter 2 시작하기'
      : '학습 시작하기'
    : allCorrect
      ? '회원가입하고 시작하기'
      : '가입 후 학습하기';

  return (
    <ResultPageFrame>
      <section
        aria-labelledby="result-title"
        className="mx-auto max-w-5xl space-y-5 pb-24 md:pb-0"
      >
        <Card className="overflow-hidden p-0">
          <div className="bg-linear-to-b from-tint to-tint-weak px-5 pt-6 sm:px-11 sm:pt-9">
            <p className="mx-auto w-fit rounded-md bg-card px-3 py-1 text-body font-bold text-primary-hover">
              100만 원과 함께한 선택 결과
            </p>
            <div className="mx-auto mt-4 flex max-w-xl flex-col items-center">
              <h1
                ref={titleRef}
                tabIndex={-1}
                id="result-title"
                className="text-center text-[2.125rem] leading-tight font-extrabold tracking-[-0.05rem] text-text-1 outline-none sm:text-[2.75rem]"
              >
                {result.tendency.name}
              </h1>
              <img
                src={imagePair[visual]}
                alt={`${result.tendency.name} 캐릭터`}
                className="mt-4 h-44 w-full object-contain object-bottom sm:h-56"
              />
            </div>
          </div>
          <p className="px-5 py-6 text-center text-body text-text-1 sm:px-11 sm:py-7 sm:text-base sm:leading-7">
            {result.tendency.description}
          </p>
        </Card>

        <Card className="p-5 sm:p-8">
          <h2 className="text-subtitle text-text-1 sm:text-title">
            여정에서 나는
          </h2>
          <ul className="mt-4 space-y-3">
            {result.journeySummaries.map((summary) => (
              <li
                key={summary.questionId}
                className="flex gap-3 text-body leading-6 text-text-2"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 size-2 shrink-0 rounded-full bg-primary"
                />
                <span>{summary.text}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-5 p-5 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-subtitle text-text-1 sm:text-title">
              돈을 굴리는 기초 상식
            </h2>
            <p className="text-body font-bold text-primary-hover">
              {knowledgeText(
                result.knowledge.correctCount,
                result.knowledge.totalCount,
              )}
            </p>
          </div>

          <div
            role="progressbar"
            aria-label="기초 상식 이해도"
            aria-valuemin={0}
            aria-valuemax={5}
            aria-valuenow={activeMeterCount}
            aria-valuetext={`5칸 중 ${activeMeterCount}칸`}
            className="grid grid-cols-5 gap-2"
          >
            {Array.from({ length: 5 }, (_, index) => (
              <span
                key={index}
                aria-hidden="true"
                className={`h-3 rounded-full ${
                  index < activeMeterCount ? 'bg-primary' : 'bg-surface-2'
                }`}
              />
            ))}
          </div>

          <div className="border-t border-surface-2 pt-5">
            <h3 className="text-caption font-bold text-text-2">헷갈린 내용</h3>
            {result.unfamiliarConcepts.length === 0 ? (
              <p className="mt-3 rounded-control bg-success-bg p-4 text-body text-success-text">
                이번에 다룬 네 가지 내용이 모두 익숙해요.
              </p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {result.unfamiliarConcepts.map((concept) => (
                  <li
                    key={`${concept.conceptTag}-${concept.pageId ?? 'pending'}`}
                    className="rounded-full bg-tint px-3.5 py-2 text-caption font-semibold text-primary-hover"
                  >
                    {concept.conceptTag}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <p className="text-center text-caption leading-6 text-text-3">
          가상 상황에서의 선택을 정리한 학습용 결과예요.
          <br />
          실제 투자 적합성 진단이나 상품 추천이 아닙니다.
        </p>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:border-0 md:bg-transparent md:pb-0 md:backdrop-blur-none">
          <div className="mx-auto flex max-w-5xl gap-3 px-5 py-3 md:px-0 md:py-0">
            <Link
              to="/diagnosis"
              onClick={clearTestResult}
              className={buttonClassName({
                variant: 'secondary',
                className: 'px-4 sm:px-6',
              })}
            >
              다시 하기
            </Link>
            <Link
              to={actionPath}
              state={diagnosisSignupState(intent)}
              className={buttonClassName({ className: 'min-w-0 flex-1' })}
            >
              {actionLabel}
            </Link>
          </div>
        </div>
      </section>
    </ResultPageFrame>
  );
}
