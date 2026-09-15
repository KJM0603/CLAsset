import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import Card from '@/components/ui/Card';
import Progress from '@/components/ui/Progress';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import {
  chapter2Assets,
  isChapter2Allocation,
  readChapter2Draft,
  type Chapter2Allocation,
} from '@/features/learning/chapter2Draft';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import { useChapterGate } from '@/features/learning/chapterGate';
import { isChapterUnlocked } from '@/features/learning/learningStatus';
import littleAnt from '@/assets/learning/char-little-v2.png';
import workerAntPop from '@/assets/learning/char-worker-pop.png';

type PlanKey = 'mine' | 'a' | 'b';

interface CompareState {
  allocation?: unknown;
  reasons?: unknown;
}

interface Plan {
  key: PlanKey;
  label: string;
  allocation: Chapter2Allocation;
  stats: { label: string; value: string; tone?: 'rise' | 'fall' }[];
  expected: string;
  tradeoff: string;
  returnRate: string;
  drawdown: string;
  reasons?: string[];
}

const comparisonPlans: Omit<Plan, 'reasons'>[] = [
  {
    key: 'a',
    label: '비교 A',
    allocation: { stock: 70, bond: 15, gold: 5, cash: 10 },
    stats: [
      { label: '기간 끝 가치', value: '100원 → 106.1원' },
      { label: '누적 수익률', value: '+6.1% 상승', tone: 'rise' },
      { label: '최대 낙폭', value: '−21.3% 하락', tone: 'fall' },
      { label: '가장 큰 성과 기여', value: '주식 +4.9%p' },
      { label: '가장 큰 하락 기여', value: '주식 −2.8%p' },
    ],
    expected:
      '이 기간에는 주식 비중이 큰 만큼 상승 구간의 성과 기여도 가장 크게 나타났어요.',
    tradeoff:
      '최대 낙폭이 세 배분 중 가장 깊었고, 현금성 몫이 작아 대기 자금도 적었어요.',
    returnRate: '+6.1%',
    drawdown: '−21.3%',
  },
  {
    key: 'b',
    label: '비교 B',
    allocation: { stock: 25, bond: 45, gold: 10, cash: 20 },
    stats: [
      { label: '기간 끝 가치', value: '100원 → 103.2원' },
      { label: '누적 수익률', value: '+3.2% 상승', tone: 'rise' },
      { label: '최대 낙폭', value: '−7.6% 하락', tone: 'fall' },
      { label: '가장 큰 성과 기여', value: '채권 +2.4%p' },
      { label: '가장 큰 하락 기여', value: '주식 −1.0%p' },
    ],
    expected: '이 기간에는 최대 낙폭이 세 배분 중 가장 작게 나타났어요.',
    tradeoff:
      '상승 구간의 성과 기여가 작았고, 채권 비중이 커 금리 변화의 영향을 더 많이 받았어요.',
    returnRate: '+3.2%',
    drawdown: '−7.6%',
  },
];

const mineResult = {
  stats: [
    { label: '기간 끝 가치', value: '100원 → 104.8원' },
    { label: '누적 수익률', value: '+4.8% 상승', tone: 'rise' as const },
    { label: '최대 낙폭', value: '−12.4% 하락', tone: 'fall' as const },
    { label: '가장 큰 성과 기여', value: '채권 +2.1%p' },
    { label: '가장 큰 하락 기여', value: '주식 −1.6%p' },
  ],
  expected:
    '주식으로 성장에 참여하면서 채권·금·현금에 역할을 나누어 한 자산에 대한 집중을 줄였어요.',
  tradeoff: '주식이 크게 내린 구간에서 전체 평가금액도 함께 내려갔어요.',
  returnRate: '+4.8%',
  drawdown: '−12.4%',
};

function donutBackground(allocation: Chapter2Allocation, active: boolean) {
  const inactive = ['#4e5968', '#8b95a1', '#adb5bd', '#d1d6db'];
  let start = 0;
  return `conic-gradient(${chapter2Assets
    .map((asset, index) => {
      const end = start + allocation[asset.key];
      const stop = `${active ? asset.color : inactive[index]} ${start}% ${end}%`;
      start = end;
      return stop;
    })
    .join(', ')})`;
}

function mixLine(allocation: Chapter2Allocation) {
  return chapter2Assets
    .map((asset) => `${asset.label} ${allocation[asset.key]}`)
    .join(' · ');
}

function PlanCard({
  plan,
  active,
  onSelect,
}: {
  plan: Plan;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={`flex w-full flex-col gap-4 rounded-card bg-card p-5 text-left transition sm:p-7 ${active ? '-translate-y-1 border-[1.5px] border-primary shadow-lg' : 'border border-border lg:text-text-3'}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className={`rounded-md px-2.5 py-1 text-caption font-bold ${active ? 'bg-tint text-primary-hover' : 'bg-surface-2 text-text-3'}`}
        >
          {plan.label}
        </span>
        <span className="text-caption font-bold text-primary-hover">
          {active ? '✓ 선택' : ''}
        </span>
      </div>
      <p className="font-bold text-text-1">{mixLine(plan.allocation)}</p>
      <div className="flex items-center gap-5">
        <div
          role="img"
          aria-label={`${plan.label} 자산 배분`}
          className="relative size-32 shrink-0 rounded-full sm:size-36"
          style={{ background: donutBackground(plan.allocation, active) }}
        >
          <span className="absolute left-1/2 top-1/2 size-[4.75rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-card sm:size-[5.25rem]" />
        </div>
        <dl className="min-w-0 flex-1 space-y-2">
          {chapter2Assets.map((asset, index) => (
            <div key={asset.key} className="flex items-center gap-2 text-sm">
              <dt className="flex flex-1 items-center gap-2 text-text-2">
                <span
                  className="size-2.5 rounded-sm"
                  style={{
                    backgroundColor: active
                      ? asset.color
                      : ['#4e5968', '#8b95a1', '#adb5bd', '#d1d6db'][index],
                  }}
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
          {plan.stats.map((stat) => (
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
      <section className="w-full rounded-control bg-tint-weak p-3.5">
        <h3 className="mb-1 text-caption font-bold text-primary-hover">
          기대할 수 있었던 점
        </h3>
        <p className="text-sm leading-6 text-text-2">{plan.expected}</p>
      </section>
      <section className="w-full rounded-control bg-surface-1 p-3.5">
        <h3 className="mb-1 text-caption font-bold text-text-3">
          감수해야 했던 점
        </h3>
        <p className="text-sm leading-6 text-text-2">{plan.tradeoff}</p>
      </section>
      {plan.reasons && (
        <p className="w-full border-t border-surface-2 pt-3 text-caption leading-6 text-text-3">
          선택 이유 · {plan.reasons.join(' / ')}
        </p>
      )}
    </button>
  );
}

export default function Chapter2ComparePage() {
  const { session } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<PlanKey>('mine');
  const [completionOpen, setCompletionOpen] = useState(false);
  const { complete } = useLearningStatus();
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const routeState = (location.state ?? {}) as CompareState;
  const savedDraft = readChapter2Draft(session?.userId);
  const allocation = isChapter2Allocation(routeState.allocation)
    ? routeState.allocation
    : savedDraft?.allocation;
  const reasons = Array.isArray(routeState.reasons)
    ? routeState.reasons.filter(
        (reason): reason is string => typeof reason === 'string',
      )
    : savedDraft?.selectedReasons;
  const gate = useChapterGate((status) => isChapterUnlocked(status, 2));

  // 가드가 끝나 제목이 그려진 뒤에 포커스를 옮긴다.
  useEffect(() => {
    if (gate) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [gate]);

  if (gate) return gate;

  if (
    !allocation ||
    Object.values(allocation).reduce((sum, value) => sum + value, 0) !== 100 ||
    !reasons?.length
  )
    return <Navigate to="/learning/chapters/2" replace />;

  const plans: Plan[] = [
    {
      key: 'mine',
      label: '내 배분',
      allocation,
      reasons,
      ...mineResult,
    },
    ...comparisonPlans,
  ];

  // 서버에 수료가 남아야 다음 장이 열린다. 저장이 끝난 뒤에만 팝업을 띄운다.
  const completeChapter = async () => {
    if (completing) return;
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
      <div className="-mx-[var(--page-gutter)] -mt-6 space-y-3 border-b border-border bg-card px-[var(--page-gutter)] py-4 md:hidden">
        <div className="flex items-center justify-between gap-3 text-caption">
          <p>
            <strong className="text-primary-hover">CHAPTER 2</strong>
            <span className="ml-2 text-text-3">배분 비교</span>
          </p>
          <strong className="text-primary-hover">7–10 / 10</strong>
        </div>
        <Progress
          value={10}
          max={10}
          label="Chapter 2 학습 화면 7–10 / 10"
          showLabel={false}
          showValue={false}
        />
      </div>
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <h1
            ref={heading}
            tabIndex={-1}
            id="chapter2-compare-title"
            className="text-display text-text-1 outline-none"
          >
            내 배분과 비교 A·B를 나란히 읽어볼게요
          </h1>
          <p className="hidden text-caption text-text-3 md:block">
            C2-07 결과 확인 · C2-08 성과 기여 · C2-09 비교 A·B · C2-10 성찰
          </p>
        </div>
        <Progress
          value={10}
          max={10}
          label="Chapter 2 학습 화면 7–10 / 10"
          className="hidden w-full max-w-[16.25rem] md:block"
        />
      </div>

      <Card className="flex items-center gap-5 border-warning-border bg-warning-bg p-4 sm:p-5">
        <img
          src={littleAnt}
          alt="작은 개미 캐릭터"
          className="hidden h-14 w-auto shrink-0 sm:block"
        />
        <p className="text-sm leading-7 text-warning-text sm:text-body">
          비교 A·B는 정답이나 추천이 아니라 다른 선택입니다. 같은 교육용 기간,
          같은 네 자산 시계열, 같은 비용·배당·환율 처리로 계산했습니다. Chapter
          2는 금액이 아니라 비중과 전체 100원 기준으로만 봅니다.
        </p>
      </Card>

      <div
        role="tablist"
        aria-label="비교할 배분"
        className="flex gap-1 rounded-control bg-surface-2 p-1 lg:hidden"
      >
        {plans.map((plan) => (
          <button
            key={plan.key}
            type="button"
            role="tab"
            aria-selected={selected === plan.key}
            onClick={() => setSelected(plan.key)}
            className={`min-h-touch flex-1 rounded-md text-sm ${selected === plan.key ? 'bg-card font-bold text-text-1 shadow-sm' : 'text-text-3'}`}
          >
            {plan.label}
          </button>
        ))}
      </div>
      <p className="hidden text-caption text-text-3 lg:block">
        카드를 누르면 그 배분이 색으로 켜지고, 나머지는 회색으로 물러나요. 지금
        보고 있는 배분:{' '}
        <strong className="text-primary-hover">
          {plans.find((plan) => plan.key === selected)?.label}
        </strong>
      </p>

      <div className="grid gap-5 lg:grid-cols-3 lg:items-stretch">
        {plans.map((plan) => (
          <div
            key={plan.key}
            className={selected === plan.key ? 'block' : 'hidden lg:block'}
          >
            <PlanCard
              plan={plan}
              active={selected === plan.key}
              onSelect={() => setSelected(plan.key)}
            />
          </div>
        ))}
      </div>

      <Card className="space-y-4 lg:hidden">
        <h2 className="text-subtitle text-text-1">세 배분 한눈에 보기</h2>
        <div className="space-y-2.5">
          {plans.map((plan) => (
            <button
              key={plan.key}
              type="button"
              onClick={() => setSelected(plan.key)}
              className={`w-full rounded-control p-3.5 text-left ${selected === plan.key ? 'border-[1.5px] border-primary bg-tint-weak' : 'border border-border bg-card'}`}
            >
              <span className="flex items-start justify-between gap-3">
                <strong
                  className={
                    selected === plan.key ? 'text-primary-hover' : 'text-text-1'
                  }
                >
                  {plan.label}
                </strong>
                <span className="text-right text-xs text-text-4">
                  {mixLine(plan.allocation)}
                </span>
              </span>
              <span className="mt-2 flex gap-4 text-caption">
                <span className="flex-1 text-text-3">
                  누적 수익률
                  <strong className="mt-0.5 block text-body text-error-text">
                    {plan.returnRate}
                  </strong>
                </span>
                <span className="flex-1 text-text-3">
                  최대 낙폭
                  <strong className="mt-0.5 block text-body text-primary-hover">
                    {plan.drawdown}
                  </strong>
                </span>
              </span>
            </button>
          ))}
        </div>
      </Card>

      <p className="text-caption leading-6 text-text-4">
        이 상황과 결과는 자산배분의 원리를 연습하기 위해 단순화한 교육용
        예시입니다. 실제 과거 투자 결과나 미래 예측이 아닙니다.
      </p>

      <nav
        aria-label="Chapter 2 학습 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
      >
        <div className="mx-auto flex max-w-[75rem] flex-col gap-2.5 sm:flex-row lg:justify-end">
          <Link
            to="/learning/chapters/2"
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
            onClick={() => void completeChapter()}
            disabled={completing}
            aria-busy={completing}
            className={buttonClassName({
              size: 'lg',
              className: 'order-1 sm:order-2',
            })}
          >
            {completing ? '수료 저장 중…' : 'Chapter 2 수료하고 Chapter 3 열기'}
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
          description="교육용으로 단순화한 상황에서 네 자산 비중 합계를 100%로 만들고, 숫자 옆에 이유를 남겼어요."
          rows={[
            { label: '마친 학습 화면', value: '10 / 10 화면' },
            {
              label: '남긴 선택 이유',
              value: `${reasons.length}개 · 언제든 고칠 수 있어요`,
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
          disclaimer="캐릭터 단계는 학습 진행을 보여주는 장식이에요. 비중의 정답 여부나 성과를 평가한 결과가 아니에요."
          onClose={() => {
            setCompletionOpen(false);
            void navigate('/learning/chapters/2/compare', { replace: true });
          }}
        />
      )}
    </section>
  );
}
