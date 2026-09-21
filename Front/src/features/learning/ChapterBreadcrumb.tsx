import { Fragment } from 'react';
import { Link } from 'react-router';
import { useLearningStatus } from './LearningStatusProvider';
import { isChapterCompleted, isChapterUnlocked } from './learningStatus';

const chapterIds = [1, 2, 3] as const;

export type ChapterId = (typeof chapterIds)[number];

/**
 * 세 장의 진입 경로. 각 장의 화면이 저장된 진도로 이어 주므로
 * 이 경로만 넘기면 마지막으로 학습한 자리에서 다시 시작한다.
 */
const chapterPath = (chapterId: ChapterId) => `/learning/chapters/${chapterId}`;

/** 학습 화면 상단의 장 이동 줄. 해금된 장은 눌러서 이어볼 수 있다. */
export default function ChapterBreadcrumb({ current }: { current: ChapterId }) {
  const { status } = useLearningStatus();
  return (
    <ol
      aria-label="학습 단계"
      className="hidden items-center gap-3 text-caption font-semibold md:flex"
    >
      {chapterIds.map((chapterId, index) => {
        const completed = status
          ? isChapterCompleted(status, chapterId)
          : false;
        // 잠긴 장은 눌러도 홈으로 되돌아가므로 링크로 두지 않는다.
        const unlocked = status ? isChapterUnlocked(status, chapterId) : false;
        const label = completed
          ? `✓ Chapter ${chapterId}`
          : `Chapter ${chapterId}`;
        return (
          <Fragment key={chapterId}>
            {index > 0 && (
              <li aria-hidden="true" className="h-px w-5 bg-border" />
            )}
            <li
              aria-current={chapterId === current ? 'step' : undefined}
              className={
                chapterId === current
                  ? 'text-primary-hover'
                  : completed
                    ? 'text-success-text'
                    : unlocked
                      ? 'text-text-3'
                      : 'text-text-disabled'
              }
            >
              {unlocked ? (
                <Link to={chapterPath(chapterId)} className="hover:underline">
                  {label}
                </Link>
              ) : (
                label
              )}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
