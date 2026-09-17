import { describe, expect, it } from 'vitest';

import {
  orderResponses,
  prepareQuestions,
} from '@/features/diagnosis/responseOrder';
import { mockTestContent } from '@/mocks/data/test';

describe('responseOrder', () => {
  const tendency = mockTestContent.questions.find(
    (question) => question.type === 'TENDENCY',
  )!;
  const knowledge = mockTestContent.questions.find(
    (question) => question.type === 'KNOWLEDGE',
  )!;

  it('성향 문항은 서버 순서를 유지한다', () => {
    expect(orderResponses(tendency, () => 0).map(({ id }) => id)).toEqual(
      tendency.responses.map(({ id }) => id),
    );
  });

  it('지식 문항의 일반 응답만 섞고 pinnedLast 응답은 마지막에 둔다', () => {
    const ordered = orderResponses(knowledge, () => 0);

    expect(ordered.at(-1)?.pinnedLast).toBe(true);
    expect(ordered.slice(0, -1).every((response) => !response.pinnedLast)).toBe(
      true,
    );
    expect(ordered.map(({ id }) => id).sort()).toEqual(
      knowledge.responses.map(({ id }) => id).sort(),
    );
  });

  it('준비된 문항을 다시 읽을 때까지 같은 배열 순서를 유지한다', () => {
    const prepared = prepareQuestions(mockTestContent.questions, () => 0.25);
    const firstRead = prepared[2]?.responses.map(({ id }) => id);
    const secondRead = prepared[2]?.responses.map(({ id }) => id);

    expect(secondRead).toEqual(firstRead);
  });
});
