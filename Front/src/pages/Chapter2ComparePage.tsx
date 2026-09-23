import CalculationPolicyNotice from '@/features/rehearsal/CalculationPolicyNotice';
import LearningTutor from '@/features/tutor/LearningTutor';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  allSituationsCleared,
  isLastSituation,
  markSituationCleared,
  nextSituation,
  readClearedSituations,
  situationPath,
} from '@/features/learning/chapter2Stage';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import ChapterBreadcrumb from '@/features/learning/ChapterBreadcrumb';
import { useChapterGate } from '@/features/learning/chapterGate';
import {
  isChapterCompleted,
  isChapterUnlocked,
} from '@/features/learning/learningStatus';
import type {
  Chapter2AssetType,
  Chapter2ComparisonType,
  Chapter2Plan,
  Chapter2PracticeResult,
  Chapter2Situation,
} from '@/features/learning/types';
import { imageAssets } from '@/assets/imageAssets';

/** 오른쪽 열에 놓을 수 있는 유형. 왼쪽은 항상 내 배분이라 MINE 은 빠진다. */
type ComparisonPlanKey = Exclude<Chapter2ComparisonType, 'MINE'>;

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

/** 오르면 빨강, 내리면 파랑. 0이면 물려받은 색을 그대로 둔다. */
function valueColor(value: number) {
  if (value > 0) return 'text-error-text';
  if (value < 0) return 'text-primary-hover';
  return '';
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

/** 도넛과 범례 점이 같은 색을 쓴다. */
function assetColor(index: number) {
  return chapter2Assets[index]!.color;
}

function mixLine(allocation: Chapter2Allocation) {
  return chapter2Assets
    .map((asset) => `${asset.label} ${allocation[asset.key]}`)
    .join(' · ');
}

function ratioPercent(ratio: number) {
  return Math.round(ratio * 100);
}

/**
 * topContribution·worstContribution 은 그 배분의 기여 기준이다. 비중이 0인 자산은
 * 반응표 수익률이 양수여도 기여가 0이라 빠진다(예: 주식 100%면 top 이 null).
 * 그래서 "이 상황에는 오른 자산이 없다"가 아니라 "이 배분에는 없다"로 읽어야 한다.
 */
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
      tone: top ? tone(top.contribution) : undefined,
    },
    {
      label: '가장 큰 하락 기여',
      value: worst
        ? `${assetOf(worst.type).label} ${percentPoint(worst.contribution)}`
        : '없음',
      tone: worst ? tone(worst.contribution) : undefined,
    },
  ];
}

function PlanCard({
  plan,
  baseValue,
  reasons,
  header,
}: {
  plan: Chapter2Plan;
  baseValue: number;
  reasons?: string[];
  /** 열 머리. 오른쪽 열은 유형을 고르는 드롭다운이 이 자리에 온다. */
  header: ReactNode;
}) {
  const label = plan.name;
  return (
    <article
      aria-label={label}
      className="flex h-full w-full min-w-0 flex-col gap-4 rounded-card border border-border bg-card p-4 text-left sm:p-7"
    >
      <div className="flex min-h-touch items-center">{header}</div>
      <p className="font-bold text-text-1">{mixLine(plan.allocation)}</p>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-5">
        <DonutChart
          segments={chapter2Assets.map((asset, index) => ({
            label: asset.label,
            value: plan.allocation[asset.key],
            color: assetColor(index),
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
                  style={{ backgroundColor: assetColor(index) }}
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
                <td
                  className={`p-2.5 text-right ${valueColor(asset.returnRate)}`}
                >
                  {percent(asset.returnRate)}
                </td>
                <td
                  className={`p-2.5 text-right font-bold ${valueColor(asset.contribution)}`}
                >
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
  const [selected, setSelected] = useState<ComparisonPlanKey>('CONSERVATIVE');
  const [completionOpen, setCompletionOpen] = useState(false);
  const { status, complete } = useLearningStatus();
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

  /** 탭이나 요약 목록에서 고르면 그 카드가 가로 목록 가운데로 온다. */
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
  const mine = plans.find((plan) => plan.comparisonType === 'MINE');
  // 오른쪽 열 후보는 서버가 준 순서(안정추구형 → 공격투자형)를 그대로 쓴다.
  const others = plans.filter((plan) => plan.comparisonType !== 'MINE');
  const other = others.find((plan) => plan.comparisonType === selected);
  const totalStages = query.situations.length;
  /*
   * 이 상황까지 마쳤다고 치고 남은 상황이 있는지 본다.
   * 상황 이동 드롭다운과 주소로 순서를 건너뛸 수 있어, '마지막 상황인가'로는 수료를 판단할 수 없다.
   * 마지막 상황부터 풀면 앞의 세 상황을 건너뛴 채로 Chapter 3이 열렸다.
   */
  const allCleared = situation
    ? allSituationsCleared(query.situations, [
        ...readClearedSituations(session?.userId),
        situation.code,
      ])
    : false;
  const stageLabel = situation
    ? `상황 ${situation.stage} / ${totalStages}`
    : '';
  const completed = status ? isChapterCompleted(status, 2) : false;
  /*
   * 이미 수료한 사람은 서버 기록을 믿는다. 클리어 기록은 이 브라우저에만 있어서,
   * 다른 브라우저로 다시 풀 때 네 상황을 또 채우게 만들면 나갈 문이 막힌다.
   * 그때는 순서상 마지막 상황에서 다음 장으로 보내던 기존 흐름을 그대로 쓴다.
   */
  const canOpenChapter3 =
    completed && situation
      ? isLastSituation(query.situations, situation.code)
      : allCleared;

  // 네 상황을 다 마쳐야 서버에 수료가 남고 다음 장이 열린다. 저장이 끝난 뒤에만 팝업을 띄운다.
  const finishSituation = async () => {
    if (!situation || completing) return;
    markSituationCleared(session?.userId, situation.code);
    if (!canOpenChapter3) {
      // 마친 상황을 다시 푼 뒤에도 바로 뒤 상황으로 이어진다.
      // 뒤가 없으면 코드 없는 주소가 아직 마치지 않은 첫 상황으로 보낸다.
      const next = nextSituation(query.situations, situation.code);
      void navigate(situationPath(next?.code));
      return;
    }
    if (completed) {
      // 이미 수료한 뒤 다시 풀 때는 축하 팝업 없이 다음 장으로만 보낸다.
      void navigate('/learning/chapters/3');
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
      className="mx-auto max-w-[75rem] space-y-6 pb-32 text-text-1 lg:pb-0"
      aria-labelledby="chapter2-compare-title"
    >
      <ChapterBreadcrumb current={2} />
      {submitted && query.status === 'success' && (
        <LearningTutor
          target={{
            mode: 'C2_RESULT',
            practice: {
              situation: submitted.situation,
              allocation: submitted.allocation,
            },
          }}
          label="자산 배분 결과"
        />
      )}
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
          <CalculationPolicyNotice policy={result.calculationPolicy} />
          {mine && (
            <div className="grid grid-cols-2 items-start gap-3 sm:gap-5">
              <PlanCard
                plan={mine}
                baseValue={result.baseValue}
                reasons={submitted.reasons}
                header={
                  <h2 className="rounded-md bg-tint px-2.5 py-1 text-caption font-bold text-primary-hover">
                    {mine.name}
                  </h2>
                }
              />
              {other && (
                <PlanCard
                  plan={other}
                  baseValue={result.baseValue}
                  header={
                    <label className="block w-full">
                      <span className="sr-only">비교할 배분 유형</span>
                      <select
                        value={selected}
                        onChange={(event) =>
                          setSelected(event.target.value as ComparisonPlanKey)
                        }
                        className="min-h-touch w-full rounded-control border border-border bg-card px-2 text-sm font-bold text-text-1 sm:px-3 sm:text-body"
                      >
                        {others.map((plan) => (
                          <option
                            key={plan.comparisonType}
                            value={plan.comparisonType}
                          >
                            {plan.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  }
                />
              )}
            </div>
          )}
        </>
      )}

      <nav
        aria-label="Chapter 2 학습 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
      >
        {/* 넓은 화면에서는 되돌아가기를 왼쪽 끝, 다음 단계를 오른쪽 끝에 둔다. */}
        <div className="mx-auto flex max-w-[75rem] flex-col gap-2.5 sm:flex-row lg:justify-between">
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
              : canOpenChapter3
                ? completed
                  ? 'Chapter 3 열기'
                  : 'Chapter 2 수료하고 Chapter 3 열기'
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
          image={imageAssets.charWorkerPop.src}
          imageAlt="일개미 캐릭터"
          title={
            <>
              👏축하합니다👏 {'\n'}Chapter 2를 수료해
              {'\n'}일개미가 되었습니다!
            </>
          }

          rows={[
            {
              label: '완료한 상황',
              value: `${totalStages} / ${totalStages}개`,
            },
            {
              label: '다음 학습',
              value: '실제 과거 시점에서 전략 확정',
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
