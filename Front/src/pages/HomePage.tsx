import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';
import Progress from '@/components/ui/Progress';
import { buttonClassName } from '@/components/ui/buttonStyles';
import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';
import {
  getChapter1Content,
  getLearningProgress,
} from '@/features/learning/api';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import {
  EMPTY_LEARNING_STATUS,
  completedChapterCount,
  isChapterCompleted,
  isChapterUnlocked,
} from '@/features/learning/learningStatus';
import type { LearningStatus } from '@/features/learning/types';
import mapEgg from '@/assets/home/world-map-egg.png';
import mapLittleAnt from '@/assets/home/world-map-little-ant.png';
import mapQueenAnt from '@/assets/home/world-map-queen-ant.png';
import mapWorkerAnt from '@/assets/home/world-map-worker-ant.png';
import styles from './HomePage.module.css';

/**
 * 수료한 챕터 수가 그대로 지도 위 캐릭터의 성장 단계다.
 * 0개면 Chapter 1을 보는 중이라 알, 3개를 모두 마치면 여왕개미다.
 */
const stageMaps = [
  { src: mapEgg, name: '알' },
  { src: mapLittleAnt, name: '작은 개미' },
  { src: mapWorkerAnt, name: '일개미' },
  { src: mapQueenAnt, name: '여왕개미' },
] as const;

/** Chapter 1의 묶음 수. */
const CHAPTER1_BUNDLES = 7;

/**
 * "C1-B03" 형태의 Chapter 1 Bundle ID에서 묶음 번호를 읽는다.
 * 다른 Chapter나 알 수 없는 형식은 Chapter 1 카드에 표시할 수 없어 null로 둔다.
 */
function bundleNumber(bundleId: string | null) {
  const parsed = Number(/^C1-B(\d+)$/.exec(bundleId ?? '')?.[1]);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= CHAPTER1_BUNDLES
    ? parsed
    : null;
}

const RESUME_CACHE_KEY = 'classet.home.resume';

/**
 * 진도 응답을 기다리는 동안 "시작해볼까요?"를 보여줬다가 뒤집히지 않도록
 * 마지막으로 확인한 묶음을 사용자별로 캐시한다. 캐시가 없으면 응답 후 한 번 갱신된다.
 */
function readCachedBundle(userId: number | undefined): number | null {
  if (typeof window === 'undefined' || userId === undefined) return null;
  try {
    const cached: unknown = JSON.parse(
      window.localStorage.getItem(RESUME_CACHE_KEY) ?? 'null',
    );
    if (typeof cached !== 'object' || cached === null) return null;
    const entry = cached as { userId?: unknown; bundle?: unknown };
    return entry.userId === userId && typeof entry.bundle === 'number'
      ? entry.bundle
      : null;
  } catch {
    return null;
  }
}

function writeCachedBundle(userId: number | undefined, bundle: number | null) {
  if (typeof window === 'undefined' || userId === undefined) return;
  try {
    window.localStorage.setItem(
      RESUME_CACHE_KEY,
      JSON.stringify({ userId, bundle }),
    );
  } catch {
    // 저장소를 막아 둔 브라우저에서는 첫 렌더 문구만 한 번 늦게 맞춰진다.
  }
}

const chapters = [
  {
    id: 1,
    name: '기초 언어',
    title: '투자 판단에 필요한 기초 언어',
    description:
      '돈의 가치·금리·채권과 네 자산, ETF, 분산, 최대 낙폭을 일곱 묶음으로 이해해요.',
    left: '20%',
    top: '51%',
    note: '',
  },
  {
    id: 2,
    name: '자산 배분',
    title: '자산 배분 연습',
    description:
      '단순화된 시장에서 주식·채권·금·현금 비중을 직접 정하고 결과를 비교해요.',
    left: '40%',
    top: '26%',
    note: 'Chapter 1을 완료하면 열려요.',
  },
  {
    id: 3,
    name: '전략 확정',
    title: '과거 상황에서 전략 확정',
    description:
      '실제 과거 시점에 확인할 수 있었던 정보만 보고 나의 전략을 확정해요.',
    left: '62.5%',
    top: '9%',
    note: 'Chapter 2를 완료하면 열려요.',
  },
] as const;

const rehearsal = {
  id: 0,
  name: '전략 실험실',
  title: '과거 시장에서 내 전략 확인',
  description: '기간과 자산 구성을 정하면 수익률과 최대 낙폭을 함께 확인해요.',
  left: '81.5%',
  top: '3%',
  note: '',
} as const;

type MapSpot = (typeof chapters)[number] | typeof rehearsal;

interface SpotProps {
  chapter: MapSpot;
  /** Chapter 1에서 이어서 볼 묶음 번호. 학습 이력이 없으면 null */
  resumeBundle: number | null;
  status: LearningStatus;
  /** 서버가 준 Chapter 1 제목. 조회 전이거나 실패하면 기본 문구를 쓴다. */
  chapter1Title?: string;
}

function chapterPath(chapter: MapSpot) {
  if (chapter.id === 0) return '/rehearsal';
  if (chapter.id === 1) return '/learning/chapters/1';
  return `/learning/chapters/${chapter.id}`;
}

/** 전략 실험실은 잠기지 않고, Chapter는 서버가 준 해금 값만 따른다. */
function isLocked(chapter: MapSpot, status: LearningStatus) {
  return chapter.id !== 0 && !isChapterUnlocked(status, chapter.id);
}

function ChapterContent({
  chapter,
  resumeBundle,
  status,
  chapter1Title,
}: SpotProps) {
  const resuming = chapter.id === 1 && resumeBundle !== null;
  const locked = isLocked(chapter, status);
  const completed = chapter.id !== 0 && isChapterCompleted(status, chapter.id);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className={styles.kind}>
          {chapter.id === 0 ? '전략 실험실' : `CHAPTER ${chapter.id}`}
        </span>
        <span className={styles.badge}>
          {locked
            ? '잠김'
            : chapter.id === 0
              ? '언제든'
              : completed
                ? '수료'
                : resuming
                  ? '학습 중'
                  : '시작 가능'}
        </span>
      </div>
      <h2 className={styles.title}>
        {chapter.id === 1 && chapter1Title ? chapter1Title : chapter.title}
      </h2>
      <p className={styles.description}>{chapter.description}</p>
      {resuming && (
        <Progress
          value={resumeBundle}
          max={CHAPTER1_BUNDLES}
          label={`묶음 ${resumeBundle} / ${CHAPTER1_BUNDLES}`}
          showValue={false}
        />
      )}
      {locked ? (
        <p className="rounded-control bg-surface-1 p-3 text-caption">
          {chapter.note}
        </p>
      ) : (
        <Link to={chapterPath(chapter)} className={styles.cta}>
          {chapter.id === 0
            ? '전략 실험실 시작하기'
            : completed
              ? '다시 학습하기'
              : resuming
                ? '이어서 학습하기'
                : '학습 시작하기'}
        </Link>
      )}
    </>
  );
}

function MapMarker({
  chapter,
  resumeBundle,
  status,
  chapter1Title,
}: SpotProps) {
  return (
    <div
      className={styles.marker}
      style={{ left: chapter.left, top: chapter.top }}
      data-locked={isLocked(chapter, status)}
      data-spot={chapter.id}
    >
      <div className={styles.pill}>
        <span className={styles.number} aria-hidden="true">
          {chapter.id === 0 ? '▶' : chapter.id}
        </span>
        {chapter.name}
      </div>
      <div className={styles.tipWrap}>
        <div className={styles.tip}>
          <ChapterContent
            chapter={chapter}
            resumeBundle={resumeBundle}
            status={status}
            chapter1Title={chapter1Title}
          />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { session } = useAuth();
  const userId = session?.userId;
  const {
    status: serverStatus,
    error: statusError,
    refresh,
  } = useLearningStatus();
  // 응답 전에는 Chapter 1만 열린 기본값으로 그리고, 도착하면 서버 값으로 바뀐다.
  const status = serverStatus ?? EMPTY_LEARNING_STATUS;
  const stageMap = stageMaps[completedChapterCount(status)]!;
  const [resumeBundle, setResumeBundle] = useState<number | null>(() =>
    readCachedBundle(userId),
  );
  const [chapter1Title, setChapter1Title] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    // 제목은 부가 정보라 실패하면 기본 문구를 그대로 쓴다.
    getChapter1Content(controller.signal)
      .then((content) => {
        if (!controller.signal.aborted) setChapter1Title(content.title);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    // 진도는 부가 정보라 실패하면 마지막으로 확인한 화면을 그대로 보여준다.
    getLearningProgress(controller.signal)
      .then((progress) => {
        if (controller.signal.aborted) return;
        const bundle = bundleNumber(progress.bundleId);
        setResumeBundle(bundle);
        writeCachedBundle(userId, bundle);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);
  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-display text-text-1">
            {session?.nickname.trim() || '회원'}님, 투자 공부를{' '}
            {resumeBundle === null ? '시작해볼까요?' : '이어가볼까요?'}
          </h1>
        </div>
        <Link
          to="/learning"
          className={buttonClassName({ variant: 'secondary' })}
        >
          학습 전체 보기
        </Link>
      </div>
      {statusError && (
        <ErrorState
          title="학습 상태를 불러오지 못했어요"
          description={statusError}
          action={<Button onClick={refresh}>다시 시도</Button>}
        />
      )}
      <div className="relative">
        <img
          src={stageMap.src}
          alt={`${stageMap.name} 단계의 학습 지도`}
          width={1672}
          height={941}
          className="w-full"
        />
        <div className="hidden lg:block">
          {[...chapters, rehearsal].map((spot) => (
            <MapMarker
              key={spot.id}
              chapter={spot}
              resumeBundle={resumeBundle}
              status={status}
              chapter1Title={chapter1Title}
            />
          ))}
        </div>
      </div>
      <div className="space-y-3 lg:hidden">
        {chapters.map((chapter) => (
          <article
            key={chapter.id}
            className={styles.mobileCard}
            data-locked={isLocked(chapter, status)}
          >
            <ChapterContent
              chapter={chapter}
              resumeBundle={resumeBundle}
              status={status}
              chapter1Title={chapter1Title}
            />
          </article>
        ))}
      </div>
      <section
        className="flex flex-col gap-5 rounded-card bg-tint p-6 lg:flex-row lg:items-center lg:justify-between"
        aria-labelledby="home-rehearsal-title"
      >
        <div className="space-y-2">
          <p className="text-caption font-bold text-primary-hover">
            전략 실험실 · 언제든 시작 가능
          </p>
          <h2 id="home-rehearsal-title" className="text-title text-text-1">
            내 전략을 과거 시장에서 확인해보세요
          </h2>
          <p>
            수익률뿐 아니라 최대 낙폭과 주요 시장 변동도 함께 확인할 수 있어요.
          </p>
          <p className="text-caption text-text-3">
            전략 실험실은 수익을 예측하거나 종목을 추천하지 않아요. 과거
            데이터로 내 전략을 연습하는 학습 기능이에요.
          </p>
        </div>
        <Link
          to="/rehearsal"
          className={buttonClassName({ size: 'lg', className: 'shrink-0' })}
        >
          전략 실험실 시작하기
        </Link>
      </section>
      <p className="text-center text-caption text-text-3">
        클라셋은 투자 교육 서비스로, 특정 상품의 수익을 보장하거나 추천하지
        않아요.
      </p>
    </section>
  );
}
