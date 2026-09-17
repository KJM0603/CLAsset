import type { TestQuestion, TestResponse } from '@/features/diagnosis/types';

type RandomSource = () => number;

function shuffle<T>(items: T[], random: RandomSource): T[] {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [
      shuffled[target] as T,
      shuffled[index] as T,
    ];
  }

  return shuffled;
}

export function orderResponses(
  question: TestQuestion,
  random: RandomSource = Math.random,
): TestResponse[] {
  if (question.type !== 'KNOWLEDGE') {
    return [...question.responses];
  }

  const movable = question.responses.filter((response) => !response.pinnedLast);
  const pinned = question.responses.filter((response) => response.pinnedLast);

  return [...shuffle(movable, random), ...pinned];
}

export function prepareQuestions(
  questions: TestQuestion[],
  random: RandomSource = Math.random,
): TestQuestion[] {
  return questions.map((question) => ({
    ...question,
    responses: orderResponses(question, random),
  }));
}
