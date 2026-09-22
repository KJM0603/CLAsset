import ResponsiveImage from '@/components/ui/ResponsiveImage';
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
    <div className="relative mx-auto aspect-square w-full max-w-[24rem] overflow-hidden rounded-[1.5rem]">
      {visual.image ? (
        <ResponsiveImage
          asset={visual.image.asset}
          alt={visual.image.alt}
          className="size-full object-contain"
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center bg-linear-to-b from-tint to-tint-weak px-7 text-center">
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

      <span className="absolute top-3.5 left-3.5 max-w-[calc(100%-1.75rem)] rounded-[0.625rem] bg-text-1/90 px-3 py-2 text-left text-xs font-bold text-white shadow-sm backdrop-blur">
        {scene}
      </span>
    </div>
  );
}
