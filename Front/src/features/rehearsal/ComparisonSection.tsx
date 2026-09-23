import CalculationPolicyNotice from '@/features/rehearsal/CalculationPolicyNotice';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import HintPopover from '@/components/ui/HintPopover';
import AllocationList from './AllocationList';
import { allocationRatios } from './allocation';
import { comparisonLabel } from './comparisonLabels';
import { manwon, percent } from './format';
import { assetGroupNames } from './issueLabels';
import { rebalancingLabel } from './rehearsalForm';
import type { AssetGroup, RebalancingPolicy, ResultComparison } from './types';

/**
 * 내 비중과 비교 배분의 차이를 사람이 읽는 문장으로 만든다.
 * 0.1%p 미만 차이는 반올림 표기가 "0.0%p"로 보여 오히려 헷갈려 걸러 낸다.
 */
function allocationDiff(
  mine: Array<{ type: AssetGroup; ratio: number }>,
  theirs: Array<{ type: AssetGroup; ratio: number }>,
) {
  const parts = theirs
    .map(({ type, ratio }) => ({
      type,
      gap: ratio - (mine.find((item) => item.type === type)?.ratio ?? 0),
    }))
    .filter(({ gap }) => Math.abs(gap) >= 0.001)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .map(
      ({ type, gap }) =>
        `${assetGroupNames[type]} ${gap > 0 ? '+' : '−'}${Math.abs(
          gap * 100,
        ).toFixed(1)}%p`,
    );
  return parts.length > 0 ? parts.join(' · ') : '내 비중과 같아요';
}

interface ComparisonCardProps {
  comparison: ResultComparison;
  mine: Array<{ type: AssetGroup; ratio: number }>;
  mineRebalancing: RebalancingPolicy;
  overlaid: boolean;
  onToggleOverlay: () => void;
}

function ComparisonCard({
  comparison,
  mine,
  mineRebalancing,
  overlaid,
  onToggleOverlay,
}: ComparisonCardProps) {
  const { name, note } = comparisonLabel(comparison.comparisonType);
  const ratios = allocationRatios(comparison.portfolio);
  // 토글 비교는 비중이 내 것과 같으므로 비중 차이 대신 리밸런싱 차이를 읽어 준다.
  const isRebalancingToggle =
    comparison.comparisonType === 'REBALANCING_TOGGLE';
  const rebalanceCount = comparison.result.rebalanceCount;
  return (
    <article className="flex w-80 shrink-0 snap-start flex-col rounded-panel border border-border bg-surface-1 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="locked">{name}</Badge>
        {comparison.comparisonType === 'SAVED' && (
          <Badge variant="progress">보관함</Badge>
        )}
      </div>
      <p className="mt-2 text-caption text-text-3">{note}</p>
      <div className="mt-4">
        <AllocationList ratios={ratios} />
      </div>
      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-body">
        <div className="flex justify-between gap-3">
          <dt className="text-text-3">최종 평가금액</dt>
          <dd className="font-semibold text-text-1">
            {manwon(comparison.result.finalValue)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-3">누적 수익률</dt>
          <dd className="font-semibold text-error-text">
            {percent(comparison.result.returnRate)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-3">최대 낙폭</dt>
          <dd className="font-semibold text-primary-hover">
            {percent(comparison.result.maxDrawdown)}
          </dd>
        </div>
      </dl>
      <CalculationPolicyNotice
        policy={comparison.result.versions?.calculationPolicy}
        compact
      />
      <div className="mt-4 border-t border-border pt-4">
        <p className="text-caption text-text-3">
          {isRebalancingToggle ? '리밸런싱 차이' : '내 비중과의 차이'}
        </p>
        <p className="mt-1 text-caption text-text-2">
          {isRebalancingToggle
            ? `리밸런싱 ${rebalancingLabel(mineRebalancing)} → ${rebalancingLabel(
                comparison.portfolio.rebalancing,
              )}${
                typeof rebalanceCount === 'number'
                  ? ` · ${rebalanceCount}회 실행`
                  : ''
              }`
            : allocationDiff(mine, ratios)}
        </p>
      </div>
      <Button
        variant={overlaid ? 'primary' : 'secondary'}
        size="sm"
        className="mt-4 w-full"
        aria-pressed={overlaid}
        onClick={onToggleOverlay}
      >
        {overlaid ? '그래프에서 빼기' : '그래프에 겹쳐 보기'}
      </Button>
    </article>
  );
}

interface ComparisonSectionProps {
  comparisons: ResultComparison[];
  mine: Array<{ type: AssetGroup; ratio: number }>;
  /** 내 실행의 리밸런싱 정책. 토글 비교 카드의 차이 문구에 쓴다. */
  mineRebalancing?: RebalancingPolicy;
  overlaidPortfolioId: number | null;
  onToggleOverlay: (portfolioId: number) => void;
}

export default function ComparisonSection({
  comparisons,
  mine,
  mineRebalancing = 'NONE',
  overlaidPortfolioId,
  onToggleOverlay,
}: ComparisonSectionProps) {
  if (comparisons.length === 0) {
    return (
      <Card className="mt-6">
        <h2 className="text-title text-text-1">
          같은 조건에서 다르게 나눴다면
        </h2>
        <p className="mt-3 text-body text-text-3">
          이 실행에는 비교할 배분이 없어요.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mt-6">
      <h2 className="text-title text-text-1">
        같은 조건에서 다르게 나눴다면
        <HintPopover label="이 비교를 읽는 법">
          당시에는 어느 배분이 이렇게 될지 알 수 없었습니다. 더 나은 배분을
          알려주는 것이 아니라 내 결과가 왜 이렇게 나왔는지를 읽는 도구예요.
        </HintPopover>
      </h2>
      <p className="mt-2 text-body text-text-3">
        같은 기간·같은 초기 투자금·같은 주식 구성에서 네 자산 비중만 다르게
        두거나, 배분은 그대로 두고 리밸런싱만 다르게 한 배분이에요.
      </p>
      {/* 비교 카드를 추천으로 읽지 않게 막는 문장이라 접지 않고 남긴다. 나머지 설명만 (!) 뒤로 보냈다. */}
      <p className="mt-3 text-caption font-semibold text-text-3">
        이 비교는 결과를 알고 난 뒤의 것이에요.
      </p>
      <div className="mt-5 overflow-x-auto pb-2">
        <div className="mx-auto flex w-fit snap-x gap-4">
          {comparisons.map((comparison) => (
            <ComparisonCard
              key={comparison.portfolio.portfolioId}
              comparison={comparison}
              mine={mine}
              mineRebalancing={mineRebalancing}
              overlaid={
                overlaidPortfolioId === comparison.portfolio.portfolioId
              }
              onToggleOverlay={() =>
                onToggleOverlay(comparison.portfolio.portfolioId)
              }
            />
          ))}
        </div>
      </div>
    </Card>
  );
}
