import { visualForQuestion } from '@/features/diagnosis/questionVisuals';

interface DiagnosisQuestionVisualProps {
  questionId: string;
  scene: string;
}

export default function DiagnosisQuestionVisual({
  questionId,
  scene,
}: DiagnosisQuestionVisualProps) {
  const visual = visualForQuestion(questionId);

  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-linear-to-b from-tint to-tint-weak">
      {visual.image ? (
        <img
          src={visual.image.src}
          alt={visual.image.alt}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center px-7 text-center">
          <span
            aria-hidden="true"
            className="grid size-16 place-items-center rounded-full bg-card text-3xl shadow-sm"
          >
            {visual.symbol}
          </span>
          <span className="mt-3 text-caption font-extrabold text-primary-hover">
            일러스트 제작 예정
          </span>
          <p className="mt-2 max-w-sm text-caption leading-5 text-text-3">
            {visual.description}
          </p>
        </div>
      )}

      <span className="absolute right-4 bottom-4 left-4 rounded-full bg-card/90 px-4 py-2 text-center text-caption font-bold text-text-1 shadow-sm backdrop-blur">
        {scene}
      </span>
    </div>
  );
}
