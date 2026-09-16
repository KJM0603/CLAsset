import type { MatchingElement, QuizElement } from './types';

export interface LearningAnswers {
  choices: Record<string, string>;
  matching: Record<string, Record<string, string>>;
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
    const selected = answers.choices[element.questionId];
    const correct = selected === element.correctOptionId;
    return (
      <fieldset className="space-y-3">
        <legend className="mb-3 text-subtitle text-text-1">
          {element.question}
        </legend>
        <p className="text-caption text-text-3">
          선택하면 바로 해설을 볼 수 있어요. 다른 답으로 다시 풀어도 괜찮아요.
        </p>
        {element.options.map((option) => (
          <label
            key={option.optionId}
            className={`flex min-h-touch cursor-pointer items-start gap-3 rounded-control border p-4 ${selected === option.optionId ? 'border-primary bg-tint' : 'border-border'}`}
          >
            <input
              type="radio"
              name={element.questionId}
              value={option.optionId}
              checked={selected === option.optionId}
              onChange={() => onChoice(element.questionId, option.optionId)}
              className="mt-1 size-5 shrink-0 accent-primary"
            />
            <span>{option.text}</span>
          </label>
        ))}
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
        <p className="text-caption text-text-3">
          정답을 선택하면 다음 페이지로 이동할 수 있어요.
        </p>
      </fieldset>
    );
  }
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
      {element.items.map((item) => {
        const value = selected[item.itemId] ?? '';
        const correct = element.answers.some(
          (answer) =>
            answer.itemId === item.itemId && answer.optionId === value,
        );
        return (
          <div
            key={item.itemId}
            className="space-y-2 rounded-control border border-border p-4"
          >
            <label className="block space-y-3">
              <span className="block font-semibold">{item.text}</span>
              <select
                value={value}
                onChange={(e) =>
                  onMatch(element.matchingId, item.itemId, e.target.value)
                }
                className="min-h-touch w-full rounded-control border border-border bg-card px-3"
              >
                <option value="">보기를 선택해 주세요</option>
                {element.options.map((option) => (
                  <option key={option.optionId} value={option.optionId}>
                    {option.text}
                  </option>
                ))}
              </select>
            </label>
            <p aria-live="polite" className="text-caption">
              {value ? (correct ? '정답이에요' : '다시 생각해 볼까요?') : ''}
            </p>
          </div>
        );
      })}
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
