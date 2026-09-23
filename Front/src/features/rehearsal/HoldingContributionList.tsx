import { percent, percentPoint, valueTone } from '@/features/rehearsal/format';
import type { HoldingContribution } from '@/features/rehearsal/types';

const typeNames: Record<HoldingContribution['type'], string> = {
  ETF: 'ETF',
  STOCK: '주식',
};

/** 종목이 둘 이상일 때만 나눠 볼 의미가 있다. 하나면 STOCK 행과 같은 값이다. */
export function hasHoldingBreakdown(
  holdings: HoldingContribution[] | undefined,
): holdings is HoldingContribution[] {
  return (holdings?.length ?? 0) >= 2;
}

/**
 * 주식 자산군 기여를 담은 종목별로 나눠 보여 준다.
 *
 * 담은 순서를 그대로 둔다. 기여 순으로 줄 세우면 "이 종목만 뺐으면" 하는 사후 선택으로 읽히기 쉽다.
 * 막대는 0을 가운데 두고 상승 기여는 오른쪽, 하락 기여는 왼쪽으로 뻗는다.
 * 길이는 목록 안에서 기여 크기를 견주기만 하며 절대 크기를 나타내지 않는다.
 */
export default function HoldingContributionList({
  holdings,
}: {
  holdings: HoldingContribution[];
}) {
  const largest = Math.max(...holdings.map((h) => Math.abs(h.contribution)), 0);
  const total = holdings.reduce((sum, h) => sum + h.contribution, 0);
  return (
    <div>
      <ul className="space-y-3">
        {holdings.map((holding) => {
          const width =
            largest > 0 ? (Math.abs(holding.contribution) / largest) * 50 : 0;
          const rising = holding.contribution >= 0;
          return (
            <li key={holding.code}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-caption">
                <span className="flex min-w-0 items-center gap-2 text-text-2">
                  <span className="shrink-0 rounded-xs bg-surface-2 px-1.5 py-0.5 text-text-3">
                    {typeNames[holding.type]}
                  </span>
                  <span className="truncate">{holding.name}</span>
                  <span className="shrink-0 text-text-3">
                    비중 {(holding.ratio * 100).toFixed(0)}%
                  </span>
                </span>
                <span className="font-semibold text-text-1">
                  <span className={valueTone(holding.returnRate)}>
                    {percent(holding.returnRate)}
                  </span>{' '}
                  <span className="font-semibold text-text-3">
                    · 기여 {percentPoint(holding.contribution)}
                  </span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3"
              >
                <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
                <span
                  className="absolute inset-y-0 rounded-full"
                  style={{
                    width: `${width}%`,
                    left: rising ? '50%' : `${50 - width}%`,
                    background: rising
                      ? 'var(--color-error)'
                      : 'var(--color-primary)',
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 flex justify-between gap-3 border-t border-border pt-2 text-caption text-text-3">
        <span>종목 기여 합계 = 주식 자산군 기여</span>
        <span className={`font-semibold ${valueTone(total)}`}>
          {percentPoint(total)}
        </span>
      </p>
    </div>
  );
}
