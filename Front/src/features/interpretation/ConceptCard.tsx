import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { learningPath } from '@/features/learning/learningFlow';
import type { Concept, LearningRef, Misconception } from './types';

/**
 * 다시 읽을 학습 위치. Chapter 1 페이지가 있으면 링크로 열고, 없으면 라벨만 보여준다.
 * 결과 화면에서 잠깐 들른 것이라 학습 진도를 덮어쓰지 않도록 skipProgressSave를 넘긴다.
 */
export function LearningRefLink({
  learningRef,
  newTab = false,
}: {
  learningRef: LearningRef | null;
  /** 튜터 채팅 창처럼 화면을 떠나면 대화가 사라지는 자리에서는 새 탭으로 연다. */
  newTab?: boolean;
}) {
  if (!learningRef) return null;
  if (learningRef.chapterId !== 1 || !learningRef.pageId) {
    return (
      <p className="mt-3 text-caption text-text-3">
        함께 보면 좋은 학습 · {learningRef.label}
      </p>
    );
  }
  return (
    <Link
      to={learningPath(learningRef.pageId)}
      state={{ skipProgressSave: true }}
      {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="mt-2 inline-flex min-h-touch items-center text-caption font-semibold text-primary-hover underline-offset-2 hover:underline"
    >
      {learningRef.label} 다시 보기
    </Link>
  );
}

interface ConceptCardProps {
  concept: Concept;
  /** 쉬운 설명을 먼저 보여준다. "잘 모르겠어요"를 골랐을 때 쓴다. */
  easierFirst?: boolean;
  /** 이 설명을 고른 이유처럼 카드 아래에 붙일 내용 */
  children?: ReactNode;
}

export function ConceptCard({
  concept,
  easierFirst = false,
  children,
}: ConceptCardProps) {
  return (
    <article className="rounded-panel border border-border bg-surface-1 p-4">
      <h4 className="text-body font-semibold text-text-1">{concept.title}</h4>
      {easierFirst ? (
        <>
          <p className="mt-2 text-caption font-semibold text-primary-hover">
            쉬운 말로
          </p>
          <p className="mt-1 text-body text-text-1">{concept.easierBody}</p>
          <p className="mt-3 text-caption font-semibold text-text-3">
            조금 더 자세히
          </p>
          <p className="mt-1 text-caption text-text-3">{concept.body}</p>
        </>
      ) : (
        <p className="mt-2 text-body text-text-2">{concept.body}</p>
      )}
      <p className="mt-2 text-caption text-text-4">한계 · {concept.limit}</p>
      {children}
      <LearningRefLink learningRef={concept.learningRef} />
    </article>
  );
}

export function MisconceptionCard({
  misconception,
}: {
  misconception: Misconception;
}) {
  return (
    <article className="rounded-panel border border-warning-border bg-warning-bg p-4">
      <p className="text-body font-semibold text-text-1">
        “{misconception.claim}”라고 생각하기 쉬워요.
      </p>
      <p className="mt-2 text-body text-text-2">{misconception.correction}</p>
      <LearningRefLink learningRef={misconception.learningRef} />
    </article>
  );
}
