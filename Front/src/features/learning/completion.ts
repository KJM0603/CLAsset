export type CompletedChapter = 1 | 2;

const COMPLETION_KEY_PREFIX = 'classet.learning.completed-chapters';

function completionKey(userId: number) {
  return `${COMPLETION_KEY_PREFIX}.${userId}`;
}

export function readCompletedChapters(
  userId: number | undefined,
): CompletedChapter[] {
  if (userId === undefined || typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(completionKey(userId)) ?? '[]',
    );
    if (!Array.isArray(value)) return [];
    const completed = value.filter(
      (chapter): chapter is CompletedChapter => chapter === 1 || chapter === 2,
    );
    if (!completed.includes(1)) return [];
    return completed.includes(2) ? [1, 2] : [1];
  } catch {
    return [];
  }
}

export function markChapterCompleted(
  userId: number | undefined,
  chapter: CompletedChapter,
) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    const completed = readCompletedChapters(userId);
    if (chapter === 2 && !completed.includes(1)) return;
    if (!completed.includes(chapter)) completed.push(chapter);
    window.localStorage.setItem(
      completionKey(userId),
      JSON.stringify(completed),
    );
  } catch {
    // ponytail: 학습 완료 API가 생기면 이 임시 브라우저 저장을 교체한다.
  }
}
