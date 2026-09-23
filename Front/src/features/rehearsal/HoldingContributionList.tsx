import { useLayoutEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import { percent, percentPoint, valueTone } from '@/features/rehearsal/format';
import type { HoldingContribution } from '@/features/rehearsal/types';

const typeNames: Record<HoldingContribution['type'], string> = {
  ETF: 'ETF',
  STOCK: '주식',
};

/**
 * 주식 자산군 기여를 담은 종목별로 나눠 보여 준다.
 *
 * 구간을 움직인 종목부터 보이도록 기여 순으로 줄 세운다. 상승 구간(`direction="up"`)은 기여가 큰
 * 순서, 하락 구간(`direction="down"`)은 기여가 가장 낮은(가장 크게 끌어내린) 순서다.
 * 기여가 같으면 담은 순서를 지킨다.
 * 막대는 0을 가운데 두고 상승 기여는 오른쪽, 하락 기여는 왼쪽으로 뻗는다.
 * 길이는 목록 안에서 기여 크기를 견주기만 하며 절대 크기를 나타내지 않는다.
 *
 * 종목을 수십 개 담을 수 있어 처음에는 앞쪽 `visibleCount`개만 펼친다.
 * 막대 기준(가장 큰 기여)과 합계는 늘 전체 종목으로 계산해 펼치기 전후 값이 같다.
 *
 * 접으면 목록이 짧아진 만큼 아래 내용이 끌려 올라와 지금 어디를 보는지 잃는다.
 * 그래서 펼칠 때 버튼의 화면 위치를 기억해 두고, 접은 뒤 버튼을 그 자리로 되돌려
 * 펼치기 전 화면이 그대로 보이게 한다.
 */
export default function HoldingContributionList({
  holdings,
  direction,
  visibleCount = 5,
}: {
  holdings: HoldingContribution[];
  direction: 'up' | 'down';
  visibleCount?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const anchorTop = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (expanded || anchorTop.current === null || !toggleRef.current) return;
    const drift =
      toggleRef.current.getBoundingClientRect().top - anchorTop.current;
    anchorTop.current = null;
    if (drift !== 0) window.scrollBy({ top: drift, behavior: 'instant' });
  }, [expanded]);

  function toggle() {
    if (!expanded && toggleRef.current)
      anchorTop.current = toggleRef.current.getBoundingClientRect().top;
    setExpanded((value) => !value);
  }

  const largest = Math.max(...holdings.map((h) => Math.abs(h.contribution)), 0);
  const total = holdings.reduce((sum, h) => sum + h.contribution, 0);
  const hiddenCount = Math.max(holdings.length - visibleCount, 0);
  // Array.prototype.sort 는 안정 정렬이라 기여가 같으면 담은 순서가 남는다
  const sorted = [...holdings].sort((a, b) =>
    direction === 'up'
      ? b.contribution - a.contribution
      : a.contribution - b.contribution,
  );
  const shown =
    expanded || hiddenCount === 0 ? sorted : sorted.slice(0, visibleCount);
  return (
    <div>
      <ul className="grid gap-y-3">
        {shown.map((holding) => {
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
      {hiddenCount > 0 && (
        <Button
          ref={toggleRef}
          size="sm"
          variant="text"
          className="mt-2 w-full"
          aria-expanded={expanded}
          onClick={toggle}
        >
          {expanded ? '접기' : '전체 보기'}
        </Button>
      )}
      <p className="mt-3 flex justify-between gap-3 border-t border-border pt-2 text-caption text-text-3">
        <span>종목 기여 합계 = 주식 자산군 기여</span>
        <span className={`font-semibold ${valueTone(total)}`}>
          {percentPoint(total)}
        </span>
      </p>
    </div>
  );
}
