// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completeChapter } from './api';
import { markChapterCompleted, readCompletedChapters } from './completion';

vi.mock('./api');
beforeEach(() => {
  vi.mocked(completeChapter).mockResolvedValue({
    chapterId: 1,
    completed: true,
  });
});
afterEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
});

describe('학습 수료 상태', () => {
  it('선행 챕터가 없는 수료 데이터는 사용하지 않고 서버에도 보내지 않는다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([2]),
    );

    expect(readCompletedChapters(7)).toEqual([]);
    markChapterCompleted(7, 2);
    expect(readCompletedChapters(7)).toEqual([]);
    expect(completeChapter).not.toHaveBeenCalled();
  });

  it('중복을 제거하고 수료 순서대로 반환한다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([2, 1, 2, 1]),
    );

    expect(readCompletedChapters(7)).toEqual([1, 2]);
  });

  it('수료를 기록할 때 서버 수료 API를 호출하고 실패해도 기록은 남긴다', async () => {
    vi.mocked(completeChapter).mockRejectedValue(new Error('down'));
    markChapterCompleted(7, 1);
    expect(completeChapter).toHaveBeenCalledWith(1);
    await Promise.resolve();
    expect(readCompletedChapters(7)).toEqual([1]);
  });
});

describe('Chapter 3 수료', () => {
  it('Chapter 2까지 마친 뒤에만 Chapter 3 수료를 기록한다', () => {
    markChapterCompleted(7, 3);
    expect(readCompletedChapters(7)).toEqual([]);

    markChapterCompleted(7, 1);
    markChapterCompleted(7, 3);
    expect(readCompletedChapters(7)).toEqual([1]);

    markChapterCompleted(7, 2);
    markChapterCompleted(7, 3);
    expect(readCompletedChapters(7)).toEqual([1, 2, 3]);
    expect(vi.mocked(completeChapter).mock.calls.map(([c]) => c)).toEqual([
      1, 2, 3,
    ]);
  });

  it('중간이 빠진 수료 데이터는 이어지는 만큼만 인정한다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([1, 3]),
    );

    expect(readCompletedChapters(7)).toEqual([1]);
  });
});
