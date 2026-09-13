import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/AuthProvider';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import {
  markChapterCompleted,
  readCompletedChapters,
} from '@/features/learning/completion';
import {
  getChapter1Content,
  getLearningProgress,
  saveLearningProgress,
} from '@/features/learning/api';
import { flattenPages, learningPath } from '@/features/learning/learningFlow';
import LearningContent from '@/features/learning/LearningContent';
import type {
  ChapterContentResponse,
  LearningProgressRequest,
} from '@/features/learning/types';
import type { LearningAnswers } from '@/features/learning/LearningQuestion';
import littleAntPop from '@/assets/learning/char-little-pop.png';

/** 진도 조회를 기다리는 한계. 넘기면 첫 페이지로 열고 기존 진도는 건드리지 않는다. */
const PROGRESS_WAIT_MS = 5000;
const ANSWERS_KEY_PREFIX = 'classet.learning.chapter1-answers';

function answerKey(userId: number) {
  return `${ANSWERS_KEY_PREFIX}.${userId}`;
}

function emptyAnswers(): LearningAnswers {
  return { choices: {}, matching: {} };
}

function readAnswers(userId: number | undefined): LearningAnswers {
  if (userId === undefined || typeof window === 'undefined')
    return emptyAnswers();
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(answerKey(userId)) ?? 'null',
    );
    if (typeof value !== 'object' || value === null) return emptyAnswers();
    const answers = value as Partial<LearningAnswers>;
    if (
      typeof answers.choices !== 'object' ||
      answers.choices === null ||
      typeof answers.matching !== 'object' ||
      answers.matching === null
    )
      return emptyAnswers();
    return answers as LearningAnswers;
  } catch {
    return emptyAnswers();
  }
}

function writeAnswers(userId: number | undefined, answers: LearningAnswers) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(answerKey(userId), JSON.stringify(answers));
  } catch {
    // 응답 이력 API가 생기기 전까지만 현재 브라우저 탭에 보존한다.
  }
}

function questionProgress(
  pages: ReturnType<typeof flattenPages>,
  answers: LearningAnswers,
) {
  const questions = pages
    .map(({ page }) => {
      const elements = page.elements.filter(
        (element) => element.type === 'QUIZ' || element.type === 'MATCHING',
      );
      if (elements.length === 0) return null;
      const answered = elements.every((element) =>
        element.type === 'QUIZ'
          ? Boolean(answers.choices[element.questionId])
          : element.items.every((item) =>
              Boolean(answers.matching[element.matchingId]?.[item.itemId]),
            ),
      );
      return { pageId: page.pageId, answered };
    })
    .filter((question) => question !== null);
  const completed = questions.filter((question) => question.answered).length;
  return {
    completed,
    total: questions.length,
    firstUnanswered: questions.find((question) => !question.answered)?.pageId,
    complete: completed === questions.length,
  };
}

export default function LearningPage() {
  const { session } = useAuth();
  const { pageId } = useParams();
  const { search, key: entryKey, state: entryState } = useLocation();
  const navigate = useNavigate();
  // 자동으로 교정된 화면인지. 이때는 서버의 기존 위치를 덮어쓰지 않는다.
  const skipProgressSave =
    (entryState as { skipProgressSave?: boolean } | null)?.skipProgressSave ===
    true;
  const [content, setContent] = useState<ChapterContentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  // 응답은 이 화면에 머무는 동안만 보존한다. 서버 응답 이력 API는 아직 없다.
  const [answers, setAnswers] = useState<LearningAnswers>(() =>
    readAnswers(session?.userId),
  );
  // pageId 없는 진입마다 저장 위치를 다시 조회한다. key가 현재 진입과 다르면 조회 전이다.
  const [saved, setSaved] = useState<{
    key: string;
    pageId: string | null;
    unknown: boolean;
  }>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    writeAnswers(session?.userId, answers);
  }, [answers, session?.userId]);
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
  }, [content, pageId, skipProgressSave]);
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
  const answered = questionProgress(pages, answers);
  const chapterCompleted = readCompletedChapters(session?.userId).includes(1);
  if (complete && !answered.complete && !chapterCompleted)
    return (
      <Navigate
        to={target(answered.firstUnanswered ?? pages[0].page.pageId)}
        replace
      />
    );
  const current = pages[complete ? pages.length - 1 : index];
  const moveNext = () => {
    if (index < pages.length - 1) {
      void navigate(target(pages[index + 1].page.pageId));
      return;
    }
    if (!answered.complete) {
      void navigate(target(answered.firstUnanswered ?? pages[0].page.pageId));
      return;
    }
    markChapterCompleted(session?.userId, 1);
    void navigate(target('complete'));
  };
  return (
    <section
      className="mx-auto max-w-4xl space-y-5 pb-24 lg:pb-0"
      aria-labelledby="learning-title"
    >
      <Card className="space-y-4">
        <p className="text-caption font-bold text-primary-hover">
          CHAPTER 1 · {content.title}
        </p>
        <label className="block space-y-2">
          <span className="text-caption">묶음·페이지 목록</span>
          <select
            aria-label="학습 페이지 선택"
            value={complete ? 'complete' : current.page.pageId}
            onChange={(e) => void navigate(target(e.target.value))}
            className="min-h-touch w-full min-w-0 rounded-control border border-border bg-card px-3 text-body"
          >
            {content.bundles.map((bundle) => (
              <optgroup key={bundle.bundleId} label={bundle.title}>
                {bundle.pages.map((page) => (
                  <option key={page.pageId} value={page.pageId}>
                    {page.pageId} · {page.title}
                  </option>
                ))}
              </optgroup>
            ))}
            {complete && <option value="complete">Chapter 1 정리</option>}
          </select>
        </label>
        <p className="text-caption">
          묶음 {current.bundleIndex + 1} / {content.bundles.length} ·{' '}
          {current.bundle.title}
        </p>
        <Progress
          value={complete ? pages.length : index + 1}
          max={pages.length}
          label="Chapter 1 현재 위치"
          aria-valuetext={`${pages.length}페이지 중 ${complete ? pages.length : index + 1}페이지`}
        />
        <p className="text-caption text-text-3">
          {complete ? pages.length : index + 1} / {pages.length} 페이지
        </p>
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
        <LearningContent
          page={current.page}
          answers={answers}
          onChoice={(questionId, optionId) =>
            setAnswers((previous) => ({
              ...previous,
              choices: { ...previous.choices, [questionId]: optionId },
            }))
          }
          onMatch={(matchingId, itemId, optionId) =>
            setAnswers((previous) => ({
              ...previous,
              matching: {
                ...previous.matching,
                [matchingId]: {
                  ...previous.matching[matchingId],
                  [itemId]: optionId,
                },
              },
            }))
          }
        />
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
            <Button onClick={moveNext}>
              {index !== pages.length - 1
                ? '다음'
                : answered.complete
                  ? 'Chapter 1 수료하고 Chapter 2 열기'
                  : '미응답 확인 문제 보기'}
            </Button>
          </div>
        </nav>
      )}
      {complete && (
        <ChapterCompletionDialog
          badge="CHAPTER 1 수료"
          image={littleAntPop}
          imageAlt="작은 개미 캐릭터"
          title={
            <>
              짝짝짝! 끝까지 해냈군요! 👏 👏
              {'\n'}작은 개미로 진화했습니다!
            </>
          }
          description="돈의 가치와 금리에서 시작해 채권, 네 자산, ETF와 종목, 분산, 최대 낙폭까지 일곱 묶음을 마쳤어요."
          rows={[
            { label: '마친 학습 묶음', value: '7 / 7 묶음 · 31화면' },
            {
              label: '응답한 확인 문제',
              value: `${answered.total} / ${answered.total} 문제`,
            },
            {
              label: '다음 학습',
              value: 'Chapter 2 · 단순화된 시장에서 나누어 보기',
            },
          ]}
          primary={{
            label: 'Chapter 2 시작하기',
            to: '/learning/chapters/2',
          }}
          secondary={{ label: '나중에 하기', to: '/home' }}
          disclaimer="캐릭터 단계는 학습 진행을 보여주는 장식이며 금융지식 수준이나 예상 수익을 평가하지 않아요."
          onClose={() =>
            void navigate(target(pages.at(-1)!.page.pageId), { replace: true })
          }
        />
      )}
    </section>
  );
}
