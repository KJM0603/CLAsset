import { type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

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
import Progress from '@/components/ui/Progress';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import type {
  TendencyType,
  TestResultResponse,
} from '@/features/diagnosis/types';
import { learningPath } from '@/features/learning/learningFlow';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTestResult(value: unknown): value is TestResultResponse {
  if (
    !isRecord(value) ||
    !isRecord(value.tendency) ||
    !isRecord(value.knowledge)
  ) {
    return false;
  }

  const { tendency, knowledge, unfamiliarConcepts } = value;
  return (
    typeof value.contentVersion === 'string' &&
    typeof tendency.type === 'string' &&
    typeof tendency.name === 'string' &&
    typeof tendency.description === 'string' &&
    typeof knowledge.correctCount === 'number' &&
    typeof knowledge.totalCount === 'number' &&
    Array.isArray(value.journeySummaries) &&
    Array.isArray(unfamiliarConcepts)
  );
}

function visualFor(correctCount: number): KnowledgeVisual {
  return correctCount >= 3 ? 'familiar' : 'unfamiliar';
}

function knowledgeText(correctCount: number, totalCount: number) {
  return `${totalCount}개 중 ${correctCount}개 내용이 익숙해요`;
}

export default function DiagnosisResultPage() {
  const { state } = useLocation();
  const { session } = useAuth();

  if (state === null) {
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

  if (!isTestResult(state)) {
    return (
      <ResultPageFrame>
        <ErrorState
          headingLevel={1}
          title="테스트 결과를 표시하지 못했어요"
          description="결과 정보가 올바르지 않아요. 테스트를 다시 진행해 주세요."
          action={
            <Link to="/diagnosis" className={buttonClassName()}>
              다시 테스트하기
            </Link>
          }
        />
      </ResultPageFrame>
    );
  }

  const result = state;
  const visual = visualFor(result.knowledge.correctCount);
  const imagePair = resultImages[result.tendency.type as TendencyType];

  if (!imagePair) {
    return (
      <ResultPageFrame>
        <ErrorState
          headingLevel={1}
          title="테스트 결과를 표시하지 못했어요"
          description="지원하지 않는 결과 유형이에요. 테스트를 다시 진행해 주세요."
          action={
            <Link to="/diagnosis" className={buttonClassName()}>
              다시 테스트하기
            </Link>
          }
        />
      </ResultPageFrame>
    );
  }

  const isFamiliar = visual === 'familiar';
  const primaryPath = session ? learningPath('C1-01') : '/signup';
  const primaryLabel = session ? '학습 시작하기' : '회원가입하고 시작하기';

  return (
    <ResultPageFrame>
      <section
        aria-labelledby="result-title"
        className="mx-auto max-w-5xl space-y-5 pb-24 md:pb-0"
      >
        <Card className="overflow-hidden p-0">
          <div className="bg-linear-to-b from-tint to-tint-weak px-5 pt-6 sm:px-11 sm:pt-9">
            <p className="mx-auto w-fit rounded-md bg-card px-3 py-1 text-body font-bold text-primary-hover">
              이 1년 동안 당신은…
            </p>
            <div className="mx-auto mt-4 flex max-w-xl flex-col items-center">
              <div className="text-center">
                <h1
                  id="result-title"
                  className="text-[2.125rem] leading-tight font-extrabold tracking-[-0.05rem] text-text-1 sm:text-[2.75rem]"
                >
                  {result.tendency.name}
                </h1>
              </div>
              <img
                src={imagePair[visual]}
                alt={`${result.tendency.name} 캐릭터가 투자 개념을 ${isFamiliar ? '익숙하게 설명하는' : '고민하는'} 모습`}
                className="mt-4 h-44 w-full object-contain object-bottom sm:h-56"
              />
            </div>
          </div>
          <div className="px-5 py-6 text-center sm:px-11 sm:py-7">
            <p className="text-caption font-bold tracking-wide text-primary-hover">
              주요 특징
            </p>
            <p className="mx-auto mt-2 max-w-2xl text-body text-text-1 sm:text-base sm:leading-7">
              {result.tendency.description}
            </p>
          </div>
        </Card>

        <Card className="space-y-5 p-5 sm:p-8">
          <div>
            <h2 className="text-subtitle text-text-1 sm:text-title">
              투자 기본 개념, 얼마나 익숙한가요?
            </h2>
            <p className="mt-1 text-body font-bold text-primary-hover">
              {knowledgeText(
                result.knowledge.correctCount,
                result.knowledge.totalCount,
              )}
            </p>
          </div>

          <Progress
            value={result.knowledge.correctCount}
            max={result.knowledge.totalCount}
            label="투자 기본 개념 정답"
            aria-valuetext={`${result.knowledge.totalCount}문항 중 ${result.knowledge.correctCount}문항 정답`}
          />

          <div className="border-t border-surface-2 pt-5">
            <h2 className="text-caption font-bold text-text-2">낯선 개념</h2>
            {result.unfamiliarConcepts.length === 0 ? (
              <p className="mt-3 rounded-control bg-success-bg p-4 text-body text-success-text">
                이번 테스트에서는 낯선 개념이 없었어요.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {result.unfamiliarConcepts.map((concept) => {
                  const pageId = concept.pageId;
                  const content = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold text-text-1">
                          {concept.conceptTag}
                        </span>
                        <span className="mt-1 block text-caption text-text-3">
                          Chapter {concept.chapter} · {concept.bundle}번째 묶음
                        </span>
                      </span>
                      <span className="shrink-0 text-caption font-semibold text-primary-hover">
                        {session
                          ? pageId
                            ? '학습하기 →'
                            : '학습 경로 준비 중'
                          : '가입 후 학습하기 →'}
                      </span>
                    </>
                  );

                  return (
                    <li key={`${concept.conceptTag}-${pageId ?? 'pending'}`}>
                      {session && !pageId ? (
                        <div className="flex items-center gap-4 rounded-control bg-surface-1 p-4">
                          {content}
                        </div>
                      ) : (
                        <Link
                          to={
                            session && pageId ? learningPath(pageId) : '/signup'
                          }
                          className="flex items-center gap-4 rounded-control bg-surface-1 p-4 transition-colors hover:bg-surface-2"
                        >
                          {content}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:border-0 md:bg-transparent md:pb-0 md:backdrop-blur-none">
          <div className="mx-auto flex max-w-5xl gap-3 px-5 py-3 md:px-0 md:py-0">
            <Link
              to="/diagnosis"
              className={buttonClassName({
                variant: 'secondary',
                className: 'px-4 sm:px-6',
              })}
            >
              다시 테스트하기
            </Link>
            <Link
              to={primaryPath}
              className={buttonClassName({ className: 'min-w-0 flex-1' })}
            >
              {primaryLabel}
            </Link>
          </div>
        </div>
      </section>
    </ResultPageFrame>
  );
}
