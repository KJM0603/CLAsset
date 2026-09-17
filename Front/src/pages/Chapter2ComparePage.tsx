import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DonutChart from '@/components/ui/chart/DonutChart';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import {
  calculateChapter2Allocation,
  getChapter2Situations,
} from '@/features/learning/api';
import {
  chapter2Assets,
  isChapter2Allocation,
  readChapter2Draft,
  type Chapter2Allocation,
  type Chapter2AssetKey,
} from '@/features/learning/chapter2Draft';
import {
  isLastSituation,
  markSituationCleared,
  nextSituation,
  situationPath,
} from '@/features/learning/chapter2Stage';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import { useChapterGate } from '@/features/learning/chapterGate';
import { isChapterUnlocked } from '@/features/learning/learningStatus';
import type {
  Chapter2AssetType,
  Chapter2ComparisonType,
  Chapter2Plan,
  Chapter2PracticeResult,
  Chapter2Situation,
} from '@/features/learning/types';
import littleAnt from '@/assets/learning/char-little-v2.png';
import workerAntPop from '@/assets/learning/char-worker-pop.png';

type PlanKey = Chapter2ComparisonType;

interface CompareState {
  situation?: unknown;
  allocation?: unknown;
  reasons?: unknown;
}

/** 배분 화면에서 넘어온 제출 내용. 새로고침하면 상황별 임시 저장에서 복구한다. */
interface Submission {
  situation: string;
  allocation: Chapter2Allocation;
  reasons: string[];
}

interface ResultQuery {
  status: 'loading' | 'success' | 'error';
  result?: Chapter2PracticeResult;
  situations: Chapter2Situation[];
  error?: string;
}

const assetKeyByType: Record<Chapter2AssetType, Chapter2AssetKey> = {
  STOCK: 'stock',
  BOND: 'bond',
  GOLD: 'gold',
  CASH: 'cash',
};

function assetOf(type: Chapter2AssetType) {
  const key = assetKeyByType[type];
  return chapter2Assets.find((asset) => asset.key === key)!;
}

/** 소수 비율을 부호가 보이는 퍼센트로. 마이너스는 하이픈이 아니라 −(U+2212)로 읽는다. */
function percent(rate: number, digits = 1) {
  const value = rate * 100;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

function percentPoint(rate: number, digits = 2) {
  return `${percent(rate, digits)}p`;
}

function tone(value: number) {
  if (value > 0) return 'rise' as const;
  if (value < 0) return 'fall' as const;
  return undefined;
}

function readSubmission(
  state: CompareState,
  userId: number | undefined,
): Submission | null {
  const situation =
    typeof state.situation === 'string' ? state.situation : null;
  if (!situation) return null;
  const saved = readChapter2Draft(userId, situation);
  const allocation = isChapter2Allocation(state.allocation)
    ? state.allocation
    : saved?.allocation;
  const reasons = Array.isArray(state.reasons)
    ? state.reasons.filter(
        (reason): reason is string => typeof reason === 'string',
      )
    : saved?.selectedReasons;
  if (!allocation || !reasons?.length) return null;
  const total = Object.values(allocation).reduce(
    (sum, value) => sum + value,
    0,
  );
  if (total !== 100) return null;
  return { situation, allocation, reasons };
}

/** 마지막으로 본 상황을 기억해 두면 새로고침해도 결과를 다시 계산할 수 있다. */
const LAST_SITUATION_KEY = 'classet.learning.chapter2-last-situation';

function readLastSituation(userId: number | undefined) {
  if (userId === undefined || typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(`${LAST_SITUATION_KEY}.${userId}`);
  } catch {
    return null;
  }
}

function writeLastSituation(userId: number | undefined, situation: string) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${LAST_SITUATION_KEY}.${userId}`, situation);
  } catch {
    // 저장이 막혀도 이번 화면은 그대로 볼 수 있다.
  }
}

/** 선택되지 않은 카드는 자산을 회색 4단계로 구분한다. 도넛과 범례 점이 같은 색을 쓴다. */
const inactiveColors = [
  'var(--color-text-2)',
  'var(--color-text-4)',
  'var(--color-text-disabled)',
  'var(--color-border-strong)',
];

function assetColor(index: number, active: boolean) {
  return active ? chapter2Assets[index]!.color : inactiveColors[index]!;
}

function mixLine(allocation: Chapter2Allocation) {
  return chapter2Assets
    .map((asset) => `${asset.label} ${allocation[asset.key]}`)
    .join(' · ');
}

function ratioPercent(ratio: number) {
  return Math.round(ratio * 100);
}

/** 해설은 서버가 고른 기여 자산과 그 자산의 사슬 한 줄로 만든다. 프론트가 문구를 지어내지 않는다. */
/**
 * topContribution·worstContribution 은 그 배분의 기여 기준이다. 비중이 0인 자산은
 * 반응표 수익률이 양수여도 기여가 0이라 빠진다(예: 주식 100%면 top 이 null).
 * 그래서 "이 상황에는 오른 자산이 없다"가 아니라 "이 배분에는 없다"로 읽어야 한다.
 */
function expectedLine(plan: Chapter2Plan) {
  const top = plan.topContribution;
  if (!top)
    return '이 배분에서는 플러스로 기여한 자산이 없었어요. 비중을 둔 자산이 모두 내려갔어요.';
  const asset = plan.assets.find((item) => item.type === top.type);
  return `${assetOf(top.type).label} ${ratioPercent(asset?.ratio ?? 0)}%가 ${percentPoint(top.contribution)}를 보탰어요 · ${asset?.chain ?? ''}`;
}

function tradeoffLine(plan: Chapter2Plan) {
  const worst = plan.worstContribution;
  if (!worst)
    return `이 배분에서는 깎아내린 자산이 없었어요. 최대 낙폭은 ${percent(plan.maxDrawdown)}였어요.`;
  const asset = plan.assets.find((item) => item.type === worst.type);
  return `${assetOf(worst.type).label} ${ratioPercent(asset?.ratio ?? 0)}%가 ${percentPoint(worst.contribution)}로 가장 많이 깎았어요 · ${asset?.chain ?? ''}`;
}

function planStats(plan: Chapter2Plan, baseValue: number) {
  const top = plan.topContribution;
  const worst = plan.worstContribution;
  return [
    {
      label: `${baseValue}원 기준 결과`,
      value: `${baseValue}원 → ${plan.endValue.toFixed(2)}원`,
    },
    {
      label: '누적 수익률',
      value: percent(plan.returnRate),
      tone: tone(plan.returnRate),
    },
    {
      label: '최대 낙폭',
      value: percent(plan.maxDrawdown),
      tone: tone(plan.maxDrawdown),
    },
    {
      label: '가장 큰 성과 기여',
      value: top
        ? `${assetOf(top.type).label} ${percentPoint(top.contribution)}`
        : '없음',
    },
    {
      label: '가장 큰 하락 기여',
      value: worst
        ? `${assetOf(worst.type).label} ${percentPoint(worst.contribution)}`
        : '없음',
    },
  ];
}

function PlanCard({
  plan,
  baseValue,
  reasons,
  active,
  onSelect,
}: {
  plan: Chapter2Plan;
  baseValue: number;
  reasons?: string[];
  active: boolean;
  onSelect: () => void;
}) {
  const label = plan.name;
  const titleId = `plan-${plan.comparisonType}-title`;
  return (
    // 카드 안에 표·제목·목록이 들어가므로 루트를 버튼으로 두지 않는다. 선택은 아래 버튼이 맡는다.
    <article
      aria-labelledby={titleId}
      className={`flex h-full w-full flex-col gap-4 rounded-card bg-card p-5 text-left transition sm:p-7 ${active ? '-translate-y-1 border-[1.5px] border-primary shadow-lg' : 'border border-border lg:text-text-3'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={titleId}
          className={`rounded-md px-2.5 py-1 text-caption font-bold ${active ? 'bg-tint text-primary-hover' : 'bg-surface-2 text-text-3'}`}
        >
          {label}
        </h2>
        <button
          type="button"
          aria-pressed={active}
          onClick={onSelect}
          className={`min-h-touch rounded-md px-2.5 text-caption font-bold ${active ? 'text-primary-hover' : 'text-text-3 hover:text-text-1'}`}
        >
          {active ? '✓ 선택됨' : '이 배분 선택'}
        </button>
      </div>
      <p className="font-bold text-text-1">{mixLine(plan.allocation)}</p>
      <div className="flex items-center gap-5">
        <DonutChart
          segments={chapter2Assets.map((asset, index) => ({
            label: asset.label,
            value: plan.allocation[asset.key],
            color: assetColor(index, active),
          }))}
          size={144}
          thickness={26}
          label={`${label} 자산 배분`}
        />
        <dl className="min-w-0 flex-1 space-y-2">
          {chapter2Assets.map((asset, index) => (
            <div key={asset.key} className="flex items-center gap-2 text-sm">
              <dt className="flex flex-1 items-center gap-2 text-text-2">
                <span
                  className="size-2.5 rounded-sm"
                  style={{ backgroundColor: assetColor(index, active) }}
                />
                {asset.label}
              </dt>
              <dd className="font-extrabold text-text-1">
                {plan.allocation[asset.key]}%
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <section className="w-full border-t border-border pt-4">
        <h3 className="mb-3 text-caption font-bold text-text-1">
          이 교육용 상황에서 나타난 결과
        </h3>
        <dl className="overflow-hidden rounded-control border border-border">
          {planStats(plan, baseValue).map((stat) => (
            <div
              key={stat.label}
              className="flex items-start justify-between gap-4 border-b border-surface-2 px-3.5 py-3 text-sm last:border-b-0"
            >
              <dt className="text-text-3">{stat.label}</dt>
              <dd
                className={`text-right font-bold ${stat.tone === 'rise' ? 'text-error-text' : stat.tone === 'fall' ? 'text-primary-hover' : 'text-text-1'}`}
              >
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="w-full">
        <h3 className="mb-3 text-caption font-bold text-text-1">
          자산별로 이렇게 움직였어요
        </h3>
        <table className="w-full border-collapse overflow-hidden rounded-control border border-border text-caption">
          <thead className="bg-surface-1 text-text-2">
            <tr>
              <th className="p-2.5 text-left font-semibold">자산</th>
              <th className="p-2.5 text-right font-semibold">비중</th>
              <th className="p-2.5 text-right font-semibold">수익률</th>
              <th className="p-2.5 text-right font-semibold">기여</th>
            </tr>
          </thead>
          <tbody>
            {plan.assets.map((asset) => (
              <tr
                key={asset.type}
                className={`border-t border-border ${asset.ratio === 0 ? 'text-text-4' : ''}`}
              >
                <th className="p-2.5 text-left font-semibold text-text-1">
                  {assetOf(asset.type).label}
                </th>
                <td className="p-2.5 text-right">
                  {ratioPercent(asset.ratio)}%
                </td>
                <td className="p-2.5 text-right">
                  {percent(asset.returnRate)}
                </td>
                <td className="p-2.5 text-right font-bold">
                  {percentPoint(asset.contribution)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-caption text-text-4">
          비중이 0%인 자산도 이 상황에서 기대되는 방향을 참고로 보여줘요.
        </p>
      </section>
      <section className="w-full rounded-control bg-tint-weak p-3.5">
        <h3 className="mb-1 text-caption font-bold text-primary-hover">
          기대할 수 있었던 점
        </h3>
        <p className="text-sm leading-6 text-text-2">{expectedLine(plan)}</p>
      </section>
      <section className="w-full rounded-control bg-surface-1 p-3.5">
        <h3 className="mb-1 text-caption font-bold text-text-3">
          감수해야 했던 점
        </h3>
        <p className="text-sm leading-6 text-text-2">{tradeoffLine(plan)}</p>
      </section>
      {reasons && (
        <p className="w-full border-t border-surface-2 pt-3 text-caption leading-6 text-text-3">
          선택 이유 · {reasons.join(' / ')}
        </p>
      )}
    </article>
  );
}

export default function Chapter2ComparePage() {
  const { session } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<PlanKey>('MINE');
  const [completionOpen, setCompletionOpen] = useState(false);
  const { complete } = useLearningStatus();
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const routeState = (location.state ?? {}) as CompareState;
  // 제출 내용은 이 화면에 들어온 시점으로 고정한다. 새로고침이면 마지막으로 본 상황의 임시 저장에서 되살린다.
  const [submitted] = useState(() =>
    readSubmission(
      typeof routeState.situation === 'string'
        ? routeState
        : { ...routeState, situation: readLastSituation(session?.userId) },
      session?.userId,
    ),
  );
  const [query, setQuery] = useState<ResultQuery>({
    status: 'loading',
    situations: [],
  });
  const cards = useRef<Partial<Record<PlanKey, HTMLDivElement | null>>>({});

  /** 탭이나 요약 목록에서 고르면 그 카드가 가로 목록 가운데로 온다. */
  const select = (type: PlanKey) => {
    setSelected(type);
    cards.current[type]?.scrollIntoView?.({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  };
  const gate = useChapterGate((status) => isChapterUnlocked(status, 2));

  useEffect(() => {
    if (submitted) writeLastSituation(session?.userId, submitted.situation);
  }, [session?.userId, submitted]);

  useEffect(() => {
    if (!submitted) return;
    const controller = new AbortController();
    Promise.all([
      calculateChapter2Allocation(
        { situation: submitted.situation, allocation: submitted.allocation },
        controller.signal,
      ),
      getChapter2Situations(controller.signal),
    ])
      .then(([result, situations]) => {
        if (!controller.signal.aborted)
          setQuery({ status: 'success', result, situations });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setQuery({
          status: 'error',
          situations: [],
          error:
            error instanceof Error
              ? error.message
              : '배분 결과를 계산하지 못했습니다.',
        });
      });
    return () => controller.abort();
  }, [retry, submitted]);

  // 가드가 끝나 제목이 그려진 뒤에 포커스를 옮긴다.
  useEffect(() => {
    if (gate) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [gate]);

  if (gate) return gate;
  if (!submitted) return <Navigate to="/learning/chapters/2" replace />;

  const result = query.result;
  const situation = result?.situation;
  const plans = result?.plans ?? [];
  const totalStages = query.situations.length;
  const last = situation
    ? isLastSituation(query.situations, situation.code)
    : false;
  const stageLabel = situation
    ? `상황 ${situation.stage} / ${totalStages}`
    : '';

  // 마지막 상황은 서버에 수료가 남아야 다음 장이 열린다. 저장이 끝난 뒤에만 팝업을 띄운다.
  const finishSituation = async () => {
    if (!situation || completing) return;
    markSituationCleared(session?.userId, situation.code);
    if (!last) {
      // 마친 상황을 다시 푼 뒤에도 바로 뒤 상황으로 이어진다.
      const next = nextSituation(query.situations, situation.code);
      void navigate(situationPath(next?.code));
      return;
    }
    setCompleting(true);
    setCompleteError(null);
    try {
      await complete(2);
      setCompletionOpen(true);
    } catch (error) {
      setCompleteError(
        error instanceof Error ? error.message : '수료를 저장하지 못했어요.',
      );
    } finally {
      setCompleting(false);
    }
  };

  return (
    <section
      className="mx-auto max-w-[75rem] space-y-6 pb-32 lg:pb-0"
      aria-labelledby="chapter2-compare-title"
    >
      <ol
        aria-label="학습 단계"
        className="hidden items-center gap-3 text-caption font-semibold md:flex"
      >
        <li className="text-success-text">✓ Chapter 1</li>
        <li aria-hidden="true" className="h-px w-5 bg-border" />
        <li aria-current="step" className="text-primary-hover">
          2 Chapter 2 · 배분 비교
        </li>
        <li aria-hidden="true" className="h-px w-5 bg-border" />
        <li className="text-text-disabled">3 Chapter 3</li>
      </ol>
      {situation && (
        <div className="-mx-[var(--page-gutter)] -mt-6 space-y-3 border-b border-border bg-card px-[var(--page-gutter)] py-4 md:hidden">
          <div className="flex items-center justify-between gap-3 text-caption">
            <p>
              <strong className="text-primary-hover">CHAPTER 2</strong>
              <span className="ml-2 text-text-3">배분 비교</span>
            </p>
            <strong className="text-primary-hover">{stageLabel}</strong>
          </div>
          <Progress
            value={situation.stage}
            max={totalStages}
            label={stageLabel}
            showLabel={false}
            showValue={false}
          />
        </div>
      )}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <h1
            ref={heading}
            tabIndex={-1}
            id="chapter2-compare-title"
            className="text-display text-text-1 outline-none"
          >
            내 배분과 투자성향 네 유형을 나란히 읽어볼게요
          </h1>
          {situation && (
            <p className="text-caption text-text-3">
              {stageLabel} · {situation.title}
            </p>
          )}
        </div>
        {situation && (
          <Progress
            value={situation.stage}
            max={totalStages}
            label={stageLabel}
            className="hidden w-full max-w-[16.25rem] md:block"
          />
        )}
      </div>

      {query.status === 'loading' && (
        <Card className="flex items-center gap-3 text-caption text-text-3">
          <Spinner label="배분 결과 계산 중" />
          <p>배분 결과를 계산하는 중이에요.</p>
        </Card>
      )}

      {query.status === 'error' && (
        <ErrorState
          title="배분 결과 계산 실패"
          description={query.error}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQuery({ status: 'loading', situations: [] });
                  setRetry((value) => value + 1);
                }}
              >
                다시 계산
              </Button>
              <Link
                to={situationPath(submitted.situation)}
                className={buttonClassName({ variant: 'secondary' })}
              >
                배분 다시 설정하기
              </Link>
            </div>
          }
        />
      )}

      {result && situation && (
        <>
          <Card className="flex items-center gap-5 border-warning-border bg-warning-bg p-4 sm:p-5">
            <img
              src={littleAnt}
              alt="작은 개미 캐릭터"
              className="hidden h-14 w-auto shrink-0 sm:block"
            />
            <p className="text-sm leading-7 text-warning-text sm:text-body">
              안정추구형·위험중립형·적극투자형·공격투자형은 정답이나 추천이
              아니라 다른 선택입니다. 다섯 배분 모두 같은 상황의 같은 반응표로
              계산했고, 실제 시장 데이터가 아니라 &lsquo;{situation.title}
              &rsquo;에서 일반적으로 기대되는 방향을 교육용 숫자로 옮긴
              값입니다. Chapter 2는 금액이 아니라 비중과 전체 {result.baseValue}
              원 기준으로만 봅니다.
            </p>
          </Card>

          <div
            role="tablist"
            aria-label="비교할 배분"
            className="flex gap-1 overflow-x-auto rounded-control bg-surface-2 p-1"
          >
            {plans.map((plan) => (
              <button
                key={plan.comparisonType}
                type="button"
                role="tab"
                aria-selected={selected === plan.comparisonType}
                onClick={() => select(plan.comparisonType)}
                className={`min-h-touch flex-1 whitespace-nowrap rounded-md px-2 text-sm ${selected === plan.comparisonType ? 'bg-card font-bold text-text-1 shadow-sm' : 'text-text-3'}`}
              >
                {plan.name}
              </button>
            ))}
          </div>
          <p className="text-caption text-text-3">
            카드를 옆으로 넘기며 비교해요. 누른 배분은 색으로 켜지고 나머지는
            회색으로 물러나요. 지금 보고 있는 배분:{' '}
            <strong className="text-primary-hover">
              {plans.find((plan) => plan.comparisonType === selected)?.name}
            </strong>
          </p>

          <div
            className="-mx-[var(--page-gutter)] flex snap-x snap-mandatory items-stretch gap-5 overflow-x-auto px-[var(--page-gutter)] pb-2"
            role="group"
            aria-label="배분 카드 가로 목록"
          >
            {plans.map((plan) => (
              <div
                key={plan.comparisonType}
                ref={(node) => {
                  cards.current[plan.comparisonType] = node;
                }}
                className="w-[min(85vw,22rem)] shrink-0 snap-start"
              >
                <PlanCard
                  plan={plan}
                  baseValue={result.baseValue}
                  reasons={
                    plan.comparisonType === 'MINE'
                      ? submitted.reasons
                      : undefined
                  }
                  active={selected === plan.comparisonType}
                  onSelect={() => select(plan.comparisonType)}
                />
              </div>
            ))}
          </div>

          <Card className="space-y-4 lg:hidden">
            <h2 className="text-subtitle text-text-1">다섯 배분 한눈에 보기</h2>
            <div className="space-y-2.5">
              {plans.map((plan) => (
                <button
                  key={plan.comparisonType}
                  type="button"
                  onClick={() => select(plan.comparisonType)}
                  className={`w-full rounded-control p-3.5 text-left ${selected === plan.comparisonType ? 'border-[1.5px] border-primary bg-tint-weak' : 'border border-border bg-card'}`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <strong
                      className={
                        selected === plan.comparisonType
                          ? 'text-primary-hover'
                          : 'text-text-1'
                      }
                    >
                      {plan.name}
                    </strong>
                    <span className="text-right text-xs text-text-4">
                      {mixLine(plan.allocation)}
                    </span>
                  </span>
                  <span className="mt-2 flex gap-4 text-caption">
                    <span className="flex-1 text-text-3">
                      누적 수익률
                      <strong
                        className={`mt-0.5 block text-body ${plan.returnRate >= 0 ? 'text-error-text' : 'text-primary-hover'}`}
                      >
                        {percent(plan.returnRate)}
                      </strong>
                    </span>
                    <span className="flex-1 text-text-3">
                      최대 낙폭
                      <strong className="mt-0.5 block text-body text-primary-hover">
                        {percent(plan.maxDrawdown)}
                      </strong>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </Card>

          <p className="text-caption leading-6 text-text-4">
            이 상황과 결과는 자산배분의 원리를 연습하기 위해 단순화한 교육용
            예시입니다. 실제 과거 투자 결과나 미래 예측이 아닙니다. 반응표 버전{' '}
            {result.modelVersion}
          </p>
        </>
      )}

      <nav
        aria-label="Chapter 2 학습 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
      >
        <div className="mx-auto flex max-w-[75rem] flex-col gap-2.5 sm:flex-row lg:justify-end">
          <Link
            to={situationPath(submitted.situation)}
            className={buttonClassName({
              variant: 'secondary',
              size: 'lg',
              className: 'order-2 sm:order-1',
            })}
          >
            배분 다시 설정하기
          </Link>
          <button
            type="button"
            disabled={!situation || completing}
            aria-busy={completing}
            onClick={() => void finishSituation()}
            className={buttonClassName({
              size: 'lg',
              className: 'order-1 sm:order-2',
            })}
          >
            {completing
              ? '수료 저장 중…'
              : last
                ? 'Chapter 2 수료하고 Chapter 3 열기'
                : '이 상황 마치고 다음 상황으로'}
          </button>
        </div>
        {completeError && (
          <p
            role="alert"
            className="mx-auto mt-2 max-w-[75rem] text-caption text-error-text lg:text-right"
          >
            {completeError} 다시 시도해 주세요.
          </p>
        )}
      </nav>

      {completionOpen && (
        <ChapterCompletionDialog
          badge="CHAPTER 2 수료"
          image={workerAntPop}
          imageAlt="일개미 캐릭터"
          title={
            <>
              Chapter 2를 다 수료해서
              {'\n'}일개미가 되었습니다!
            </>
          }
          description="교육용으로 단순화한 네 상황에서 자산 비중 합계를 100%로 만들고, 숫자 옆에 이유를 남겼어요."
          rows={[
            { label: '마친 상황', value: `${totalStages} / ${totalStages}개` },
            {
              label: '남긴 선택 이유',
              value: `${submitted.reasons.length}개 · 언제든 고칠 수 있어요`,
            },
            {
              label: '다음 학습',
              value: 'Chapter 3 · 실제 과거 시점에서 전략 확정',
            },
          ]}
          primary={{
            label: 'Chapter 3 시작하기',
            to: '/learning/chapters/3',
          }}
          secondary={{ label: '나중에 하기', to: '/home' }}
          onClose={() => {
            setCompletionOpen(false);
            void navigate('/learning/chapters/2/compare', { replace: true });
          }}
        />
      )}
    </section>
  );
}
