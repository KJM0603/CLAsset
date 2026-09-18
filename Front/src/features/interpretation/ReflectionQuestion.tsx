import { useId } from 'react';
import Button from '@/components/ui/Button';
import type { InterpretationChoice, InterpretationQuestion } from './types';

interface ReflectionQuestionProps {
  question: InterpretationQuestion;
  selectedChoiceId: string | null;
  onSelect: (choiceId: string) => void;
}

function acknowledgement(choice: InterpretationChoice) {
  return choice.easier
    ? '괜찮아요. 아래 설명을 쉬운 말부터 보여 드릴게요.'
    : '고른 답에 맞춰 아래 설명을 이어서 보여 드릴게요.';
}

/**
 * 채점하지 않는 성찰 질문. 서버가 준 선택지("잘 모르겠어요", "설명 먼저 볼게요" 포함)를 모두 보여주고,
 * 어떤 답을 골라도 설명 층으로 이어진다. 고른 답은 설명을 보여주는 순서만 바꾼다.
 */
export default function ReflectionQuestion({
  question,
  selectedChoiceId,
  onSelect,
}: ReflectionQuestionProps) {
  const headingId = useId();
  const selected =
    question.choices.find((choice) => choice.id === selectedChoiceId) ?? null;
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-panel border border-border bg-surface-1 p-5"
    >
      <p className="text-caption font-semibold text-primary-hover">
        생각해 보기
      </p>
      <h3 id={headingId} className="mt-1 text-subtitle text-text-1">
        {question.text}
      </h3>
      <p className="mt-1 text-caption text-text-3">
        편하게 골라 주세요. 고른 답에 따라 아래 설명을 보여 주는 순서만
        바뀌어요.
      </p>
      <div
        role="group"
        aria-labelledby={headingId}
        className="mt-4 flex flex-wrap gap-2"
      >
        {question.choices.map((choice) => {
          const pressed = choice.id === selectedChoiceId;
          return (
            <Button
              key={choice.id}
              size="sm"
              variant={pressed ? 'primary' : 'secondary'}
              aria-pressed={pressed}
              onClick={() => onSelect(choice.id)}
            >
              {choice.label}
            </Button>
          );
        })}
      </div>
      {/* 알림 영역은 비어 있어도 남겨 둬야 처음 고를 때도 읽어 준다. */}
      <p role="status" className="mt-3 text-caption text-text-2 empty:mt-0">
        {selected ? acknowledgement(selected) : null}
      </p>
    </section>
  );
}
