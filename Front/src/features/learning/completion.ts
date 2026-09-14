export type CompletedChapter = 1 | 2 | 3;

const CHAPTERS = [1, 2, 3] as const;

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
    // 선행 챕터가 빠진 데이터는 믿지 않는다. 1부터 끊기지 않고 이어지는 만큼만 인정한다.
    const completed: CompletedChapter[] = [];
    for (const chapter of CHAPTERS) {
      if (!value.includes(chapter)) break;
      completed.push(chapter);
    }
    return completed;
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
    // 앞 챕터를 건너뛴 수료는 기록하지 않는다.
    if (chapter > 1 && !completed.includes((chapter - 1) as CompletedChapter))
      return;
    if (!completed.includes(chapter)) completed.push(chapter);
    window.localStorage.setItem(
      completionKey(userId),
      JSON.stringify(completed),
    );
  } catch {
    // ponytail: 학습 완료 API가 생기면 이 임시 브라우저 저장을 교체한다.
  }
}
