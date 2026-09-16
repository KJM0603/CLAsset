import type { LearningStatus } from './types';

/** 서버 응답 전 기본값. Chapter 1만 열려 있고 수료는 없다. 화면 첫 렌더에만 쓴다. */
export const EMPTY_LEARNING_STATUS: LearningStatus = {
  chapters: [1, 2, 3].map((chapterId) => ({
    chapterId,
    completed: false,
    unlocked: chapterId === 1,
  })),
};

export function isChapterCompleted(status: LearningStatus, chapterId: number) {
  return (
    status.chapters.find((chapter) => chapter.chapterId === chapterId)
      ?.completed ?? false
  );
}

/** 해금 여부는 서버 값만 따른다. 프론트가 선행 조건을 다시 계산하지 않는다. */
export function isChapterUnlocked(status: LearningStatus, chapterId: number) {
  return (
    status.chapters.find((chapter) => chapter.chapterId === chapterId)
      ?.unlocked ?? false
  );
}

/** 수료한 Chapter 수. 홈 지도와 전략 실험실 캐릭터의 성장 단계가 이 값이다. */
export function completedChapterCount(status: LearningStatus) {
  return status.chapters.filter((chapter) => chapter.completed).length;
}
