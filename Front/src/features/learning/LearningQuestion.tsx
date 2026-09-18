import type { LearningOption, MatchingElement, QuizElement } from './types';

/**
 * 답이 아닌 "잘 모르겠어요" 보기는 화면에서 뺀다.
 * 보기 아이디는 콘텐츠마다 규칙이 달라(서버는 O04, 목은 OUNKNOWN) 문구로 가른다.
 */
function isUnknownOption(option: LearningOption) {
  return option.text.replace(/[.\s]+$/, '') === '잘 모르겠어요';
}

export interface LearningAnswers {
  choices: Record<string, string>;
  matching: Record<string, Record<string, string>>;
}

/** 보기는 콘텐츠 순서 그대로 둔다. 답이 아닌 보기("잘 모르겠어요")는 넣지 않는다. */
function displayOptions(element: MatchingElement) {
  const answerIds = new Set(element.answers.map((answer) => answer.optionId));
  return element.options.filter((option) => answerIds.has(option.optionId));
}

/**
 * 문항을 콘텐츠 순서와 다르게 놓는다. 그대로 두면 첫 문항의 답이 첫 보기가 되어 답이 드러난다.
 * 아이디로 정한 고정 순서라 렌더마다 같고, 어느 자리도 같은 자리 보기가 답이 되지 않을 때까지 한 칸씩 민다.
 */
function displayItems(
  element: MatchingElement,
  options: { optionId: string }[],
) {
  const answerOf = new Map(
    element.answers.map((answer) => [answer.itemId, answer.optionId]),
  );
  const score = (id: string) =>
    [...id].reduce(
      (sum, char, index) =>
        (sum + char.charCodeAt(0) * (index + 7) ** 3) % 9973,
      0,
    );
  let items = [...element.items].sort(
    (a, b) => score(a.itemId) - score(b.itemId),
  );
  const givesAnswerAway = (list: typeof items) =>
    list.some(
      (item, index) => answerOf.get(item.itemId) === options[index]?.optionId,
    );
  for (
    let shift = 0;
    shift < items.length && givesAnswerAway(items);
    shift += 1
  ) {
    items = [...items.slice(1), items[0]!];
  }
  return items;
}

export default function LearningQuestion({
  element,
  answers,
  onChoice,
  onMatch,
}: {
  element: QuizElement | MatchingElement;
  answers: LearningAnswers;
  onChoice: (questionId: string, optionId: string) => void;
  onMatch: (matchingId: string, itemId: string, optionId: string) => void;
}) {
  if (element.type === 'QUIZ') {
    const options = element.options.filter(
      (option) =>
        option.optionId === element.correctOptionId || !isUnknownOption(option),
    );
    // 서버에 남은 선택이 화면에서 뺀 보기면 아직 풀지 않은 것으로 둔다.
    const stored = answers.choices[element.questionId];
    const selected = options.some((option) => option.optionId === stored)
      ? stored
      : undefined;
    const correct = selected === element.correctOptionId;
    return (
      <fieldset className="space-y-3">
        <legend className="mb-3 text-subtitle text-text-1">
          {element.question}
        </legend>
        <p className="text-caption text-text-3">
          선택하면 바로 해설을 볼 수 있어요. 다른 답으로 다시 풀어도 괜찮아요.
        </p>
        {options.map((option) => {
          // 고른 보기에서 맞았는지가 바로 보여야 한다. 아래 해설까지 내려가지 않아도 알 수 있게.
          const picked = selected === option.optionId;
          const state = !picked ? 'idle' : correct ? 'correct' : 'wrong';
          return (
            <label
              key={option.optionId}
              className={`flex min-h-touch cursor-pointer items-start gap-3 rounded-control border p-4 ${
                state === 'correct'
                  ? 'border-success bg-success-bg'
                  : state === 'wrong'
                    ? 'border-error bg-error-bg'
                    : 'border-border'
              }`}
            >
              <input
                type="radio"
                name={element.questionId}
                value={option.optionId}
                checked={picked}
                onChange={() => onChoice(element.questionId, option.optionId)}
                className={`mt-1 size-5 shrink-0 ${
                  state === 'correct'
                    ? 'accent-success'
                    : state === 'wrong'
                      ? 'accent-error'
                      : 'accent-primary'
                }`}
              />
              <span className="flex-1">{option.text}</span>
              {/* 맞았는지는 아래 해설 박스가 읽어 주므로 이 표시는 장식이다. */}
              {state !== 'idle' && (
                <strong
                  aria-hidden="true"
                  className={`shrink-0 text-caption ${state === 'correct' ? 'text-success-text' : 'text-error-text'}`}
                >
                  {state === 'correct' ? '✓ 정답' : '✕ 오답'}
                </strong>
              )}
            </label>
          );
        })}
        <div aria-live="polite" aria-atomic="true">
          {selected && (
            <div
              className={`space-y-2 rounded-control border p-4 ${correct ? 'border-success-border bg-success-bg' : 'border-warning-border bg-warning-bg'}`}
            >
              <p className="font-bold">
                {correct ? '정답이에요' : '다시 생각해 볼까요?'}
              </p>
              <p>{correct ? element.correctFeedback : element.wrongFeedback}</p>
            </div>
          )}
        </div>
      </fieldset>
    );
  }
  const options = displayOptions(element);
  const items = displayItems(element, options);
  const selected = answers.matching[element.matchingId] ?? {};
  const answered = element.items.every((item) =>
    Boolean(selected[item.itemId]),
  );
  return (
    <section className="space-y-4">
      <h2 className="text-subtitle text-text-1">{element.question}</h2>
      <p className="text-caption text-text-3">
        각 설명에 맞는 보기를 골라보세요. 같은 보기를 다시 고르거나 답을 바꿀 수
        있어요.
      </p>
      {/* 문항 넷을 2열로 놓아 한 화면에 들어오게 한다. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => {
          const value = selected[item.itemId] ?? '';
          const correct = element.answers.some(
            (answer) =>
              answer.itemId === item.itemId && answer.optionId === value,
          );
          const state = !value ? 'empty' : correct ? 'correct' : 'wrong';
          return (
            <div
              key={item.itemId}
              className={`relative rounded-control border p-4 ${
                state === 'correct'
                  ? 'border-success-border bg-success-bg'
                  : state === 'wrong'
                    ? 'border-error'
                    : 'border-border'
              }`}
            >
              {state === 'correct' && (
                <span
                  aria-hidden="true"
                  className="absolute right-4 top-4 font-bold text-success-text"
                >
                  ✓
                </span>
              )}
              <label className="block space-y-3">
                <span className="block pr-6 font-semibold">{item.text}</span>
                <select
                  value={value}
                  onChange={(e) =>
                    onMatch(element.matchingId, item.itemId, e.target.value)
                  }
                  className={`min-h-touch w-full rounded-control border bg-card px-3 ${state === 'wrong' ? 'border-error' : 'border-border'}`}
                >
                  <option value="">보기를 선택해 주세요</option>
                  {options.map((option) => (
                    <option key={option.optionId} value={option.optionId}>
                      {option.text}
                    </option>
                  ))}
                </select>
              </label>
              {/* 맞았는지는 테두리와 체크로 보이고, 읽어 주는 문장은 화면에서 감춘다. */}
              <p aria-live="polite" className="sr-only">
                {value ? (correct ? '정답이에요' : '다시 생각해 볼까요?') : ''}
              </p>
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {answered && (
          <p className="rounded-control bg-tint p-4">{element.feedback}</p>
        )}
      </div>
      <p className="text-caption text-text-3">
        모든 항목을 바르게 연결하면 다음 페이지로 이동할 수 있어요.
      </p>
    </section>
  );
}
