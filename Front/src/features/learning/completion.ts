import { completeChapter } from './api';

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

/**
 * 수료를 브라우저에 기록하고 서버에도 남긴다.
 * 해금 판단은 아직 브라우저 기록을 쓰므로 서버 저장 실패가 화면 흐름을 막지 않는다.
 */
export function markChapterCompleted(
  userId: number | undefined,
  chapter: CompletedChapter,
) {
  if (userId === undefined || typeof window === 'undefined') return;
  const completed = readCompletedChapters(userId);
  // 앞 챕터를 건너뛴 수료는 기록하지 않는다.
  if (chapter > 1 && !completed.includes((chapter - 1) as CompletedChapter))
    return;
  try {
    if (!completed.includes(chapter)) completed.push(chapter);
    window.localStorage.setItem(
      completionKey(userId),
      JSON.stringify(completed),
    );
  } catch {
    // 브라우저 저장이 막혀도 서버 기록은 시도한다.
  }
  // ponytail: 해금 상태 조회 API(GET /api/learning/status)가 연동되면 브라우저 기록을 걷어낸다.
  void (async () => {
    try {
      await completeChapter(chapter);
    } catch {
      // 수료 저장 실패는 학습 진행을 막지 않는다.
    }
  })();
}
