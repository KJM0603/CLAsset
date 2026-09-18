import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import {
  answersFromContent,
  getAnsweredChapter1BundleIds,
  getChapter1AnswerProgress,
} from '@/features/learning/chapter1Answers';
import {
  getChapter1Content,
  getChapter2Situations,
  getLearningProgress,
} from '@/features/learning/api';
import {
  currentSituation,
  readClearedSituations,
  situationPath,
} from '@/features/learning/chapter2Stage';
import { useAuth } from '@/features/auth/AuthProvider';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import {
  EMPTY_LEARNING_STATUS,
  completedChapterCount,
  isChapterCompleted,
} from '@/features/learning/learningStatus';
import { flattenPages, learningPath } from '@/features/learning/learningFlow';
import type {
  Chapter2Situation,
  ChapterContentResponse,
  LearningProgress,
} from '@/features/learning/types';
import eggImage from '@/assets/landing/char-egg-v3.png';
import littleAntImage from '@/assets/landing/char-little-v2.png';
import queenAntImage from '@/assets/landing/char-queen-v4.png';
import workerAntImage from '@/assets/landing/char-worker-v2.png';

/** 진도 API가 늦어도 전체 화면 진입을 계속 막지 않는 최대 시간. */
const PROGRESS_WAIT_MS = 5000;

interface ChapterCardProps {
  number: number;
  title: string;
  description: string;
  status: string;
  statusVariant: BadgeVariant;
  active?: boolean;
  children?: ReactNode;
  action?: ReactNode;
  last?: boolean;
}

function ChapterCard({
  number,
  title,
  description,
  status,
  statusVariant,
  active = false,
  children,
  action,
  last = false,
}: ChapterCardProps) {
  return (
    <li className="md:grid md:grid-cols-[3rem_minmax(0,1fr)] md:gap-5">
      <div className="hidden flex-col items-center md:flex">
        <span
          aria-hidden="true"
          className={`flex size-8 shrink-0 items-center justify-center rounded-full text-caption font-bold ${active ? 'bg-primary text-white' : 'bg-surface-2 text-text-4'}`}
        >
          {number}
        </span>
        {!last && (
          <span aria-hidden="true" className="mt-2 w-0.5 flex-1 bg-border" />
        )}
      </div>
      <Card
        variant={active ? 'accent' : 'default'}
        className="mb-5 grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-center"
      >
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden="true"
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-bold md:hidden ${active ? 'bg-primary text-white' : 'bg-surface-2 text-text-4'}`}
            >
              {number}
            </span>
            <span
              className={`text-caption font-bold tracking-wide ${active ? 'text-primary-hover' : 'text-text-4'}`}
            >
              CHAPTER {number}
            </span>
            <Badge variant={statusVariant} className="ml-auto md:ml-0">
              {status}
            </Badge>
          </div>
          <h2 className="text-subtitle text-text-1">{title}</h2>
          <p className="text-body text-text-3">{description}</p>
          {children}
        </div>
        {action && <div className="min-w-0">{action}</div>}
      </Card>
    </li>
  );
}

export default function LearningOverviewPage() {
  const {
    status: serverStatus,
    error: statusError,
    refresh: refreshStatus,
  } = useLearningStatus();
  const [content, setContent] = useState<ChapterContentResponse | null>(null);
  const [progress, setProgress] = useState<
    LearningProgress | null | undefined
  >();
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const { session } = useAuth();
  // Chapter 2 상황 목록. Chapter 1 카드의 묶음 칩처럼 상황을 바로 골라 들어가는 데 쓴다.
  const [situations, setSituations] = useState<Chapter2Situation[]>([]);
  const chapter2Unlocked = isChapterCompleted(
    serverStatus ?? EMPTY_LEARNING_STATUS,
    1,
  );

  useEffect(() => {
    if (!chapter2Unlocked) return;
    const controller = new AbortController();
    getChapter2Situations(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setSituations(items);
      })
      .catch(() => {
        // 상황 목록은 부가 정보다. 실패해도 시작 버튼으로 진입할 수 있으니 칩만 생략한다.
      });
    return () => controller.abort();
  }, [chapter2Unlocked, retry]);

  useEffect(() => {
    const controller = new AbortController();
    getChapter1Content(controller.signal)
      .then((data) => {
        flattenPages(data);
        if (!controller.signal.aborted) setContent(data);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : '학습 내용을 불러오지 못했습니다.',
          );
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (!controller.signal.aborted)
        setProgress((current) => (current === undefined ? null : current));
    }, PROGRESS_WAIT_MS);
    getLearningProgress(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setProgress(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProgress(null);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [retry]);

  if (error)
    return (
      <ErrorState
        headingLevel={1}
        title="학습 과정을 불러오지 못했어요"
        description={error}
        action={
          <Button
            onClick={() => {
              setError(null);
              setContent(null);
              setProgress(undefined);
              setRetry((value) => value + 1);
            }}
          >
            다시 시도
          </Button>
        }
      />
    );

  // 수료·해금 상태가 없으면 어떤 챕터를 열어 줄지 알 수 없어 화면을 그리지 않는다.
  if (statusError)
    return (
      <ErrorState
        headingLevel={1}
        title="학습 상태를 불러오지 못했어요"
        description={statusError}
        action={<Button onClick={refreshStatus}>다시 시도</Button>}
      />
    );

  if (!content || progress === undefined)
    return (
      <div className="space-y-4 py-20 text-center">
        <Spinner label="학습 과정 조회 중" className="mx-auto" />
        <p>나의 학습 과정을 불러오는 중이에요</p>
      </div>
    );

  const status = serverStatus ?? EMPTY_LEARNING_STATUS;
  const chapter1Completed = isChapterCompleted(status, 1);
  const chapter2Completed = isChapterCompleted(status, 2);
  const chapter3Completed = isChapterCompleted(status, 3);
  const completedCount = completedChapterCount(status);
  const clearedSituations = readClearedSituations(session?.userId);
  const currentCode = currentSituation(situations, clearedSituations)?.code;
  const pages = flattenPages(content);
  const answers = answersFromContent(content);
  const answerProgress = getChapter1AnswerProgress(content, answers);
  const answeredBundleIds = getAnsweredChapter1BundleIds(content, answers);
  const savedPage =
    progress?.chapterId === 1
      ? pages.find(({ page }) => page.pageId === progress.pageId)
      : undefined;
  const currentPage = savedPage ?? pages[0];
  const chapter1Started = Boolean(savedPage || answerProgress.completed);
  const chapter1Path =
    progress === null
      ? '/learning/chapters/1'
      : learningPath(currentPage.page.pageId);
  const stage = chapter3Completed
    ? { name: '여왕개미', image: queenAntImage, alt: '여왕개미 캐릭터' }
    : chapter2Completed
      ? { name: '일개미', image: workerAntImage, alt: '일개미 캐릭터' }
      : chapter1Completed
        ? { name: '작은 개미', image: littleAntImage, alt: '작은 개미 캐릭터' }
        : { name: '알', image: eggImage, alt: '알 캐릭터' };
  const next = chapter3Completed
    ? {
        label: '학습 전 과정 수료',
        detail: '전략 실험실 · 기간과 투자금을 직접 정해요',
        action: '전략 실험실로 이어가기',
        path: '/rehearsal',
      }
    : chapter2Completed
      ? {
          label: 'Chapter 3 시작 가능',
          detail: '과거 상황에서 전략 확정',
          action: 'Chapter 3 시작하기',
          path: '/learning/chapters/3',
        }
      : chapter1Completed
        ? {
            label: 'Chapter 2 시작 가능',
            detail: '단순화된 시장에서 네 자산 배분',
            action: 'Chapter 2 시작하기',
            path: '/learning/chapters/2',
          }
        : {
            label: chapter1Started ? 'Chapter 1 진행 중' : 'Chapter 1 시작 전',
            detail: `${currentPage.bundle.title} · ${currentPage.page.title}`,
            action: chapter1Started ? '이어서 학습하기' : '학습 시작하기',
            path: chapter1Path,
          };

  return (
    <section
      className="space-y-8 md:space-y-10"
      aria-labelledby="overview-title"
    >
      <Card className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-3 gap-y-4 p-5 sm:p-8 md:grid-cols-[minmax(0,1fr)_9.5rem] md:gap-x-11 md:px-11 md:py-9">
        <div className="min-w-0">
          <h1 id="overview-title" className="text-display text-text-1">
            나의 투자 학습
          </h1>
          <p className="mt-2 text-body text-text-3">
            개념을 배우고, 직접 배분하고, 과거 상황에서 전략을 만들어보세요.
          </p>
        </div>
        <div className="col-start-2 row-start-1 flex size-22 shrink-0 items-end justify-center overflow-hidden rounded-full bg-tint md:row-span-2 md:size-38">
          <img
            src={stage.image}
            alt={stage.alt}
            className="max-h-[88%] w-auto"
          />
        </div>
        <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge>현재 단계 · {stage.name}</Badge>
            <span className="text-caption text-text-3">{next.label}</span>
          </div>
          <div className="mt-5 max-w-[30rem]">
            <Progress
              value={completedCount}
              max={3}
              label="전체 학습 진행률 · 완료한 챕터"
              aria-valuetext={`3개 챕터 중 ${completedCount}개 완료`}
            />
            <p className="mt-2.5 text-caption text-text-3">
              다음 학습 · <strong className="text-text-1">{next.detail}</strong>
            </p>
          </div>
          <Link
            to={next.path}
            className={buttonClassName({
              size: 'lg',
              className: 'mt-6 w-full md:w-auto',
            })}
          >
            {next.action}
          </Link>
        </div>
      </Card>

      <div>
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-title text-text-1">학습 과정</h2>
          <p className="text-caption text-text-3">
            Chapter 1 → 2 → 3 순서로 이어져요
          </p>
        </div>
        <ol>
          <ChapterCard
            number={1}
            title={content.title}
            description="돈의 가치에서 시작해 금리·채권, 네 자산, 투자 전 질문, ETF, 분산, 최대 낙폭까지 일곱 묶음으로 이어져요."
            status={
              chapter1Completed
                ? '수료'
                : chapter1Started
                  ? '진행 중'
                  : '시작 가능'
            }
            statusVariant={chapter1Completed ? 'complete' : 'progress'}
            active={!chapter1Completed}
            action={
              <div className="space-y-4">
                <Progress
                  value={answerProgress.completed}
                  max={answerProgress.total}
                  label="확인 문제 응답"
                  aria-valuetext={`${answerProgress.total}개 확인 문제 중 ${answerProgress.completed}개 응답`}
                />
                <p className="text-caption text-text-3">
                  {answerProgress.completed} / {answerProgress.total} 문제
                </p>
                <Link
                  to={chapter1Path}
                  className={buttonClassName({ className: 'w-full' })}
                >
                  {chapter1Completed
                    ? '다시 학습하기'
                    : chapter1Started
                      ? '이어서 학습하기'
                      : '학습 시작하기'}
                </Link>
              </div>
            }
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {content.bundles.map((bundle, index) => {
                const answered = answeredBundleIds.includes(bundle.bundleId);
                const current = currentPage.bundle.bundleId === bundle.bundleId;
                return (
                  <Link
                    key={bundle.bundleId}
                    to={learningPath(bundle.pages[0].pageId)}
                    className={`inline-flex min-h-touch items-center gap-2 rounded-control border px-3.5 text-caption sm:rounded-full ${
                      answered
                        ? 'border-success-border bg-success-bg text-success-text'
                        : current
                          ? 'border-primary bg-tint-weak font-semibold text-primary-hover'
                          : 'border-border bg-card text-text-3'
                    }`}
                  >
                    <span aria-hidden="true">
                      {answered ? '✓' : current ? '●' : '○'}
                    </span>
                    {index + 1}. {bundle.title}
                  </Link>
                );
              })}
            </div>
          </ChapterCard>

          <ChapterCard
            number={2}
            title="단순화된 시장에서 네 자산 배분"
            description="교육용으로 단순화한 상황을 읽고, 주식·채권·금·현금 비중 합계를 100%로 만들고 선택 이유를 남겨요."
            status={
              chapter2Completed
                ? '수료'
                : chapter1Completed
                  ? '시작 가능'
                  : '잠김'
            }
            statusVariant={
              chapter2Completed
                ? 'complete'
                : chapter1Completed
                  ? 'progress'
                  : 'locked'
            }
            active={chapter1Completed && !chapter2Completed}
            action={
              chapter1Completed ? (
                <Link
                  to="/learning/chapters/2"
                  className={buttonClassName({ className: 'w-full' })}
                >
                  {chapter2Completed ? '다시 학습하기' : 'Chapter 2 시작하기'}
                </Link>
              ) : (
                <span
                  className={buttonClassName({
                    state: 'disabled',
                    className: 'w-full',
                  })}
                >
                  시작하기
                </span>
              )
            }
          >
            {!chapter1Completed && (
              <p className="rounded-control bg-surface-1 p-3 text-caption text-text-2">
                Chapter 1의 일곱 확인 문제를 모두 맞히고 수료하면 열려요. 틀려도
                다시 선택할 수 있어요.
              </p>
            )}
            {chapter1Completed && situations.length > 0 && (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {situations.map((situation) => {
                  const done = clearedSituations.includes(situation.code);
                  const current = currentCode === situation.code && !done;
                  return (
                    <Link
                      key={situation.code}
                      to={situationPath(situation.code)}
                      className={`inline-flex min-h-touch items-center gap-2 rounded-control border px-3.5 text-caption sm:rounded-full ${
                        done
                          ? 'border-success-border bg-success-bg text-success-text'
                          : current
                            ? 'border-primary bg-tint-weak font-semibold text-primary-hover'
                            : 'border-border bg-card text-text-3'
                      }`}
                    >
                      <span aria-hidden="true">
                        {done ? '✓' : current ? '●' : '○'}
                      </span>
                      {situation.stage}. {situation.title}
                    </Link>
                  );
                })}
              </div>
            )}
          </ChapterCard>

          <ChapterCard
            number={3}
            title="과거 상황에서 전략 확정"
            description="당시 확인할 수 있었던 정보만 보고 자산 비중과 종목을 선택한 뒤, 과거 결과를 학습용으로 확인해요."
            status={
              chapter3Completed
                ? '수료'
                : chapter2Completed
                  ? '시작 가능'
                  : '잠김'
            }
            statusVariant={
              chapter3Completed
                ? 'complete'
                : chapter2Completed
                  ? 'progress'
                  : 'locked'
            }
            active={chapter2Completed && !chapter3Completed}
            last
            action={
              chapter2Completed ? (
                <Link
                  to="/learning/chapters/3"
                  className={buttonClassName({ className: 'w-full' })}
                >
                  {chapter3Completed ? '다시 학습하기' : 'Chapter 3 시작하기'}
                </Link>
              ) : (
                <span
                  className={buttonClassName({
                    state: 'disabled',
                    className: 'w-full',
                  })}
                >
                  시작하기
                </span>
              )
            }
          >
            {!chapter2Completed && (
              <p className="rounded-control bg-surface-1 p-3 text-caption text-text-2">
                Chapter 2의 배분 결과까지 확인하면 열려요.
              </p>
            )}
          </ChapterCard>
        </ol>
      </div>

      <p className="text-center text-caption text-text-3">
        캐릭터 단계와 학습 진행은 투자 성과나 금융지식 수준을 평가하지 않아요.
      </p>
    </section>
  );
}
