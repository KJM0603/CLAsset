import { Link } from 'react-router';

import { imageAssets } from '@/assets/imageAssets';
import ResponsiveImage from '@/components/ui/ResponsiveImage';

interface DiagnosisHeaderProps {
  onBack?: () => void;
  backDisabled?: boolean;
  stepLabel?: string;
  progress?: {
    value: number;
    max: number;
  };
}

export default function DiagnosisHeader({
  onBack,
  backDisabled = false,
  stepLabel,
  progress,
}: DiagnosisHeaderProps) {
  const percentage =
    progress && progress.max > 0
      ? Math.min(100, Math.max(0, (progress.value / progress.max) * 100))
      : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
      <div className="page-container grid h-15 grid-cols-[3rem_1fr_3rem] items-center">
        {onBack ? (
          <button
            type="button"
            aria-label="이전 문항"
            disabled={backDisabled}
            onClick={onBack}
            className="grid size-10 place-items-center rounded-control text-2xl text-text-1 transition-colors hover:bg-tint disabled:cursor-not-allowed disabled:opacity-40"
          >
            ‹
          </button>
        ) : (
          <span aria-hidden="true" />
        )}

        <Link
          to="/"
          aria-label="CLAsset 홈"
          className="mx-auto inline-flex items-center justify-center"
        >
          <ResponsiveImage
            asset={imageAssets.logo}
            alt="CLAsset"
            className="h-6 w-auto"
          />
        </Link>

        <span className="text-right text-caption font-bold text-text-3">
          {stepLabel}
        </span>
      </div>

      {progress && (
        <div
          role="progressbar"
          aria-label="테스트 진행률"
          aria-valuemin={0}
          aria-valuemax={progress.max}
          aria-valuenow={progress.value}
          className="h-1 bg-surface-2"
        >
          <div
            className="h-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${percentage}%` }}
          />
        </div>
      )}
    </header>
  );
}
