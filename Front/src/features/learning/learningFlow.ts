import type { ChapterContentResponse } from './types';

export const learningPath = (pageId: string) =>
  `/learning/chapters/1/${encodeURIComponent(pageId)}`;

export function flattenPages(content: ChapterContentResponse) {
  const pages = content.bundles.flatMap((bundle, bundleIndex) =>
    bundle.pages.map((page) => ({ page, bundle, bundleIndex })),
  );
  if (
    content.chapterId !== 1 ||
    pages.length === 0 ||
    new Set(pages.map((p) => p.page.pageId)).size !== pages.length ||
    pages.some(
      (p) =>
        !p.page.pageId ||
        !p.page.title ||
        !Array.isArray(p.page.elements) ||
        p.page.elements.length === 0,
    )
  ) {
    throw new Error(
      '학습 콘텐츠 구성을 확인할 수 없습니다. 다시 시도해 주세요.',
    );
  }
  return pages;
}
