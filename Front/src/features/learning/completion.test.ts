// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { markChapterCompleted, readCompletedChapters } from './completion';

afterEach(() => localStorage.clear());

describe('학습 수료 상태', () => {
  it('선행 챕터가 없는 수료 데이터는 사용하지 않는다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([2]),
    );

    expect(readCompletedChapters(7)).toEqual([]);
    markChapterCompleted(7, 2);
    expect(readCompletedChapters(7)).toEqual([]);
  });

  it('중복을 제거하고 수료 순서대로 반환한다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([2, 1, 2, 1]),
    );

    expect(readCompletedChapters(7)).toEqual([1, 2]);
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
  });

  it('중간이 빠진 수료 데이터는 이어지는 만큼만 인정한다', () => {
    localStorage.setItem(
      'classet.learning.completed-chapters.7',
      JSON.stringify([1, 3]),
    );

    expect(readCompletedChapters(7)).toEqual([1]);
  });
});
