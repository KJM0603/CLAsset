import LearningTutor from '@/features/tutor/LearningTutor';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/AuthProvider';
import ChapterBreadcrumb from '@/features/learning/ChapterBreadcrumb';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import {
  answersFromContent,
  emptyChapter1Answers,
  getAnsweredChapter1BundleIds,
  getChapter1AnswerProgress,
  isQuestionPageCorrect,
} from '@/features/learning/chapter1Answers';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import {
  EMPTY_LEARNING_STATUS,
  isChapterCompleted,
} from '@/features/learning/learningStatus';
import {
  getChapter1Content,
  getLearningProgress,
  saveLearningProgress,
  saveLearningResponse,
} from '@/features/learning/api';
import { flattenPages, learningPath } from '@/features/learning/learningFlow';
import LearningContent from '@/features/learning/LearningContent';
import type {
  ChapterContentResponse,
  LearningProgressRequest,
  LearningResponseRequest,
} from '@/features/learning/types';
import type { LearningAnswers } from '@/features/learning/LearningQuestion';
import { imageAssets } from '@/assets/imageAssets';

/** 진도 조회를 기다리는 한계. 넘기면 첫 페이지로 열고 기존 진도는 건드리지 않는다. */
const PROGRESS_WAIT_MS = 5000;

const REACHED_KEY = 'classet.learning.chapter1-reached';

/**
 * Chapter 1에서 가장 멀리 본 묶음 번호(1부터).
 * 서버 진도는 "지금 있는 위치"만 알려 주므로, 앞 묶음으로 돌아가도 열어 둘 범위는 따로 남긴다.
 */
function readReachedBundle(userId: number | undefined) {
  if (typeof window === 'undefined' || userId === undefined) return 1;
  try {
    const parsed = Number(
      window.localStorage.getItem(`${REACHED_KEY}.${userId}`),
    );
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

function writeReachedBundle(userId: number | undefined, bundleNumber: number) {
  if (typeof window === 'undefined' || userId === undefined) return;
  try {
    window.localStorage.setItem(
      `${REACHED_KEY}.${userId}`,
      String(bundleNumber),
    );
  } catch {
    // 저장이 막혀도 이번 세션의 이동은 그대로 된다.
  }
}

/** 묶음 일곱 개가 한 줄에 들어가면 글자가 잘게 눌려 4개씩 끊어 가운데 놓는다. */
const BUNDLES_PER_ROW = 4;

function bundleRows(bundles: ChapterContentResponse['bundles']) {
  const rows = [];
  for (let start = 0; start < bundles.length; start += BUNDLES_PER_ROW) {
    rows.push(bundles.slice(start, start + BUNDLES_PER_ROW));
  }
  return rows;
}

export default function LearningPage() {
  const {
    status: learningStatus,
    loading: statusLoading,
    complete: completeOnServer,
  } = useLearningStatus();
  const { session } = useAuth();
  const userId = session?.userId;
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const { pageId } = useParams();
  const { search, key: entryKey, state: entryState } = useLocation();
  const navigate = useNavigate();
  // 자동으로 교정된 화면인지. 이때는 서버의 기존 위치를 덮어쓰지 않는다.
  // 수료 팝업은 수료를 막 저장한 이동에서만 연다. 주소로 다시 들어오면 열지 않는다.
  const justCompleted =
    (entryState as { justCompleted?: boolean } | null)?.justCompleted === true;
  const skipProgressSave =
    (entryState as { skipProgressSave?: boolean } | null)?.skipProgressSave ===
    true;
  const [content, setContent] = useState<ChapterContentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  // 서버가 콘텐츠에 합쳐 준 답안으로 시작하고, 선택할 때마다 서버에 저장한다.
  const [answers, setAnswers] = useState<LearningAnswers>(emptyChapter1Answers);
  // pageId 없는 진입마다 저장 위치를 다시 조회한다. key가 현재 진입과 다르면 조회 전이다.
  const [saved, setSaved] = useState<{
    key: string;
    pageId: string | null;
    unknown: boolean;
  }>();
  const heading = useRef<HTMLHeadingElement>(null);
  // 문제별로 요청 하나만 보내고, 기다리는 동안에는 가장 최근 답안만 남긴다.
  const savingResponses = useRef(new Set<string>());
  const pendingResponses = useRef(new Map<string, LearningResponseRequest>());
  const flushResponse = (elementId: string) => {
    const body = pendingResponses.current.get(elementId);
    if (!body || savingResponses.current.has(elementId)) return;
    pendingResponses.current.delete(elementId);
    savingResponses.current.add(elementId);
    saveLearningResponse(1, elementId, body)
      .catch(() => {
        // 답안 저장 실패는 학습 진행을 막지 않는다. 화면 선택은 그대로 둔다.
      })
      .finally(() => {
        savingResponses.current.delete(elementId);
        flushResponse(elementId);
      });
  };
  const queueResponse = (elementId: string, body: LearningResponseRequest) => {
    pendingResponses.current.set(elementId, body);
    flushResponse(elementId);
  };
  useEffect(() => {
    if (pageId !== undefined) return;
    const controller = new AbortController();
    let settled = false;
    const land = (pageId: string | null, unknown: boolean) => {
      if (settled || controller.signal.aborted) return;
      settled = true;
      setSaved({ key: entryKey, pageId, unknown });
    };
    // 진도는 부가 정보다. 응답이 늦어도 학습 진입을 막지 않고 첫 페이지를 연다.
    const timer = setTimeout(() => land(null, true), PROGRESS_WAIT_MS);
    getLearningProgress(controller.signal)
      .then((progress) => land(progress.pageId, false))
      .catch(() => land(null, true));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [pageId, entryKey]);
  // 요청 하나만 보내고, 기다리는 동안에는 가장 최근 위치만 남긴다.
  const savingProgress = useRef(false);
  const pendingProgress = useRef<LearningProgressRequest | null>(null);
  useEffect(() => {
    if (!content || pageId === undefined || pageId === 'complete') return;
    if (skipProgressSave) return;
    const bundle = content.bundles.find((b) =>
      b.pages.some((p) => p.pageId === pageId),
    );
    if (!bundle) return;
    const bundleNumber = content.bundles.indexOf(bundle) + 1;
    if (bundleNumber > readReachedBundle(userId))
      writeReachedBundle(userId, bundleNumber);
    pendingProgress.current = {
      chapterId: 1,
      bundleId: bundle.bundleId,
      pageId,
    };
    if (savingProgress.current) return;
    savingProgress.current = true;
    void (async () => {
      try {
        while (pendingProgress.current) {
          const next = pendingProgress.current;
          pendingProgress.current = null;
          try {
            await saveLearningProgress(next);
          } catch {
            // 진도 저장 실패는 학습 진행을 막지 않고 다음 최신 위치를 시도한다.
          }
        }
      } finally {
        savingProgress.current = false;
      }
    })();
  }, [content, pageId, skipProgressSave, userId]);
  useEffect(() => {
    const controller = new AbortController();
    getChapter1Content(controller.signal)
      .then((data) => {
        flattenPages(data);
        if (controller.signal.aborted) return;
        setAnswers(answersFromContent(data));
        setContent(data);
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
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pageId, content]);
  const target = (id: string) => learningPath(id) + search;
  if (error)
    return (
      <ErrorState
        headingLevel={1}
        title="학습 내용을 불러오지 못했어요"
        description={error}
        action={
          <Button
            onClick={() => {
              setError(null);
              setRetry((value) => value + 1);
            }}
          >
            다시 시도
          </Button>
        }
      />
    );
  const resuming = pageId === undefined;
  if (!content || (resuming && saved?.key !== entryKey))
    return (
      <div className="space-y-4 py-20 text-center">
        <Spinner label="Chapter 1 학습 내용 조회 중" className="mx-auto" />
        <p>Chapter 1 학습 내용을 불러오는 중이에요</p>
      </div>
    );
  const pages = flattenPages(content);
  const complete = pageId === 'complete';
  const index = pages.findIndex((p) => p.page.pageId === pageId);
  if (!complete && index < 0) {
    // 잘못된 pageId로 들어온 경우는 저장 위치를 보지 않고 첫 페이지로 간다.
    const resume =
      (resuming && pages.find((p) => p.page.pageId === saved?.pageId)) ||
      pages[0];
    const skipRedirectSave =
      !resuming || saved?.unknown === true || saved?.pageId != null;
    return (
      <Navigate
        to={target(resume.page.pageId)}
        replace
        state={skipRedirectSave ? { skipProgressSave: true } : null}
      />
    );
  }
  const answered = getChapter1AnswerProgress(content, answers);
  // 정리 화면은 수료 여부로 진입을 판단하므로 서버 상태가 오기 전에는 그리지 않는다.
  if (complete && statusLoading)
    return (
      <div className="py-20 text-center" role="status">
        <Spinner label="학습 상태 확인 중" className="mx-auto" />
      </div>
    );
  const chapterCompleted = isChapterCompleted(
    learningStatus ?? EMPTY_LEARNING_STATUS,
    1,
  );
  if (complete && !answered.complete && !chapterCompleted)
    return (
      <Navigate
        to={target(answered.firstUnanswered ?? pages[0].page.pageId)}
        replace
      />
    );
  if (complete && chapterCompleted && !justCompleted)
    return <Navigate to={target(pages.at(-1)!.page.pageId)} replace />;
  const current = pages[complete ? pages.length - 1 : index];
  // 지금까지 본 묶음까지만 눌러서 갈 수 있다. 아직 안 본 묶음은 색과 잠금으로 구분한다.
  // 이 브라우저 기록이 없어도 저장된 답안이 있는 묶음까지는 연다. 확인 문제가 묶음 끝에
  // 있고 응답은 정답과 다르므로, 다음 묶음은 정답을 맞혀 들어갈 때 열린다.
  const answeredBundleIds = getAnsweredChapter1BundleIds(content, answers);
  const lastAnsweredBundle = content.bundles.reduce(
    (last, bundle, bundleIndex) =>
      answeredBundleIds.includes(bundle.bundleId) ? bundleIndex + 1 : last,
    0,
  );
  const reachedBundle = chapterCompleted
    ? content.bundles.length
    : Math.max(
        readReachedBundle(userId),
        current.bundleIndex + 1,
        lastAnsweredBundle,
      );
  // 확인 문제가 있는 페이지는 정답을 맞혀야 다음으로 넘어간다. 마지막 페이지의 버튼은
  // 다음 이동이 아니라 수료나 미응답 페이지로의 복귀라서 막지 않는다.
  const blockedByQuestion =
    index !== pages.length - 1 &&
    isQuestionPageCorrect(current.page, answers) === false;
  const moveNext = async () => {
    if (index < pages.length - 1) {
      void navigate(target(pages[index + 1].page.pageId));
      return;
    }
    if (!answered.complete) {
      void navigate(target(answered.firstUnanswered ?? pages[0].page.pageId));
      return;
    }
    // 이미 수료한 뒤에 다시 누르면 수료 팝업이 아니라 다음 장으로 이어 준다.
    if (chapterCompleted) {
      void navigate('/learning/chapters/2');
      return;
    }
    // 서버에 수료가 남아야 Chapter 2가 열린다. 저장이 끝난 뒤에만 정리 화면으로 간다.
    if (completing) return;
    setCompleting(true);
    setCompleteError(null);
    try {
      await completeOnServer(1);
      void navigate(target('complete'), { state: { justCompleted: true } });
    } catch (error) {
      setCompleteError(
        error instanceof Error ? error.message : '수료를 저장하지 못했어요.',
      );
    } finally {
      setCompleting(false);
    }
  };
  return (
    <section
      className="mx-auto max-w-4xl space-y-5 pb-24 text-text-1 lg:pb-0"
      aria-labelledby="learning-title"
    >
      <ChapterBreadcrumb current={1} />
      {!complete && (
        <LearningTutor
          target={{ mode: 'C1', pageId: current.page.pageId }}
          label={current.page.title}
        />
      )}
      <Card className="space-y-4 min-[1400px]:fixed min-[1400px]:left-[calc(50vw-42rem)] min-[1400px]:top-28 min-[1400px]:w-52 min-[1400px]:space-y-3">
        <p className="text-caption font-bold text-primary-hover">
          CHAPTER 1 · {content.title}
        </p>
        {/* 항목을 누르면 그 항목의 첫 개념으로 간다. 페이지 단위 이동은 아래 이전·다음이 맡는다. */}
        <nav aria-label="학습 목차" className="space-y-1 text-caption">
          {bundleRows(content.bundles).map((row, rowIndex) => (
            <div
              key={row[0]!.bundleId}
              className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 min-[1400px]:flex-col min-[1400px]:items-start"
            >
              {row.map((bundle, columnIndex) => {
                const bundleIndex = rowIndex * BUNDLES_PER_ROW + columnIndex;
                const first = bundle.pages[0];
                const here = !complete && bundleIndex === current.bundleIndex;
                const seen = bundleIndex + 1 <= reachedBundle;
                return (
                  <Fragment key={bundle.bundleId}>
                    {columnIndex > 0 && (
                      <span
                        aria-hidden="true"
                        className="text-border-strong min-[1400px]:hidden"
                      >
                        |
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!first || !seen}
                      aria-current={here ? 'step' : undefined}
                      onClick={() =>
                        first && void navigate(target(first.pageId))
                      }
                      className={`min-h-touch rounded-md px-1 font-semibold transition-colors ${
                        seen
                          ? `text-primary-hover hover:underline ${here ? 'underline' : ''}`
                          : 'cursor-not-allowed text-text-1'
                      }`}
                    >
                      {bundleIndex + 1}. {bundle.title}
                    </button>
                  </Fragment>
                );
              })}
            </div>
          ))}
        </nav>
      </Card>
      <Card className="space-y-3">
        <p className="text-caption">{current.bundle.title}</p>
        <Progress
          value={complete ? pages.length : index + 1}
          max={pages.length}
          label={`${complete ? pages.length : index + 1} / ${pages.length} 페이지`}
          aria-valuetext={`${pages.length}페이지 중 ${complete ? pages.length : index + 1}페이지`}
        />
      </Card>
      <Card className="space-y-6 p-5 sm:p-8">
        <h1
          id="learning-title"
          ref={heading}
          tabIndex={-1}
          className="text-display text-text-1 outline-none"
        >
          {complete ? 'Chapter 1 핵심 내용 정리' : current.page.title}
        </h1>
        {complete ? (
          <div className="space-y-5">
            <p className="text-body text-text-2">
              {content.completion.message}
            </p>
            <ul className="list-disc space-y-3 pl-5 text-body text-text-2">
              {content.completion.reviewItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : (
          <LearningContent
            page={current.page}
            answers={answers}
            onChoice={(questionId, optionId) => {
              setAnswers((previous) => ({
                ...previous,
                choices: { ...previous.choices, [questionId]: optionId },
              }));
              queueResponse(questionId, {
                type: 'QUIZ',
                selectedOptionId: optionId,
              });
            }}
            onMatch={(matchingId, itemId, optionId) => {
              // 연결형은 항목 하나가 아니라 현재 선택 전체를 저장한다.
              const selections = { ...answers.matching[matchingId] };
              if (optionId) selections[itemId] = optionId;
              else delete selections[itemId];
              setAnswers((previous) => ({
                ...previous,
                matching: { ...previous.matching, [matchingId]: selections },
              }));
              queueResponse(matchingId, { type: 'MATCHING', selections });
            }}
          />
        )}
      </Card>
      {!complete && (
        <nav
          aria-label="학습 페이지 이동"
          className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
        >
          <div className="mx-auto flex max-w-4xl justify-between gap-3">
            <Button
              variant="secondary"
              disabled={index === 0}
              onClick={() =>
                void navigate(target(pages[index - 1].page.pageId))
              }
            >
              이전
            </Button>
            <Button
              onClick={() => void moveNext()}
              loading={completing}
              disabled={blockedByQuestion}
              aria-describedby={
                blockedByQuestion ? 'learning-next-hint' : undefined
              }
            >
              {index !== pages.length - 1
                ? '다음'
                : !answered.complete
                  ? '미응답 확인 문제 보기'
                  : chapterCompleted
                    ? 'Chapter 2 시작하기'
                    : 'Chapter 1 수료하기'}
            </Button>
          </div>
          {blockedByQuestion && (
            <p
              id="learning-next-hint"
              className="mx-auto mt-2 max-w-4xl text-right text-caption text-text-3"
            >
              확인 문제를 맞히면 다음으로 넘어가요. 다시 선택할 수 있어요.
            </p>
          )}
          {completeError && (
            <p
              role="alert"
              className="mx-auto mt-2 max-w-4xl text-right text-caption text-error-text"
            >
              {completeError} 다시 시도해 주세요.
            </p>
          )}
        </nav>
      )}
      {complete && (
        <ChapterCompletionDialog
          image={imageAssets.charLittlePop.src}
          imageAlt="작은 개미 캐릭터"
          title={
            <>
              짝짝짝! 끝까지 해냈군요! 👏 👏
              {'\n'}작은 개미로 진화했습니다!
            </>
          }
          description="돈의 가치와 금리에서 시작해 채권, 네 자산, ETF와 종목, 분산, 최대 낙폭까지 일곱 묶음을 마쳤어요."
          rows={[
            {
              label: '마친 학습 묶음',
              value: `${content.bundles.length} / ${content.bundles.length} 단원 · ${pages.length} 페이지`,
            },
            {
              label: '응답한 확인 문제',
              value: `${answered.total} / ${answered.total} 문제`,
            },
            {
              label: '다음 학습',
              value: '단순화된 시장에서 나누어 보기',
            },
          ]}
          primary={{
            label: 'Chapter 2 시작하기',
            to: '/learning/chapters/2',
          }}
          secondary={{ label: '나중에 하기', to: '/home' }}
          onClose={() =>
            void navigate(target(pages.at(-1)!.page.pageId), { replace: true })
          }
        />
      )}
    </section>
  );
}
