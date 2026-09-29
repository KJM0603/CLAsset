import LearningTutor from '@/features/tutor/LearningTutor';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import Card from '@/components/ui/Card';
import DonutChart from '@/components/ui/chart/DonutChart';
import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import { getChapter2Situations } from '@/features/learning/api';
import {
  chapter2Assets as assets,
  initialChapter2Allocation,
  readChapter2Draft,
  writeChapter2Draft,
  type Chapter2Allocation as Allocation,
  type Chapter2AssetKey as AssetKey,
} from '@/features/learning/chapter2Draft';
import {
  currentSituation,
  previousSituation,
  readClearedSituations,
  situationPath,
} from '@/features/learning/chapter2Stage';
import ChapterBreadcrumb from '@/features/learning/ChapterBreadcrumb';
import { useChapterGate } from '@/features/learning/chapterGate';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import {
  isChapterCompleted,
  isChapterUnlocked,
} from '@/features/learning/learningStatus';
import type { Chapter2Situation } from '@/features/learning/types';

const reasons = [
  '기업 성장과 배당에 참여할 몫을 두었다',
  '이자와 상환 약속이 있는 자산을 함께 담았다',
  '국제 금가격·환율과 연결되는 자산을 일부 담았다',
  '바로 사용할 수 있는 현금성 몫을 남겼다',
  '한 자산에 대한 집중을 줄이려 했다',
  '금리·물가·경기 조건의 불확실성을 고려했다',
] as const;

interface SituationsQuery {
  status: 'loading' | 'success' | 'error';
  items: Chapter2Situation[];
  error?: string;
}

function clampPercentage(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function AllocationSummary({
  allocation,
  total,
}: {
  allocation: Allocation;
  total: number;
}) {
  const complete = total === 100;
  const status = complete
    ? '설정 완료'
    : total > 100
      ? `${total - 100}% 초과`
      : `${100 - total}% 부족`;

  return (
    <Card className="space-y-5 lg:border-[1.5px] lg:border-primary">
      <div className="flex items-start justify-between gap-3">
        <p className="text-caption font-semibold text-text-3">
          <span className="md:hidden">현재 합계</span>
          <span className="hidden md:inline">현재 배분</span>
        </p>
        <span
          className={`rounded-md px-3 py-1 text-caption font-semibold ${complete ? 'bg-tint text-primary-hover' : 'bg-error-bg text-error-text'}`}
        >
          {status}
        </span>
      </div>
      <output
        aria-live="polite"
        className={`hidden text-[2.125rem] font-extrabold md:block ${complete ? 'text-text-1' : 'text-error-text'}`}
      >
        {total}%
      </output>
      <DonutChart
        segments={assets.map((asset) => ({
          label: asset.label,
          value: allocation[asset.key],
          color: asset.color,
        }))}
        thickness={32}
        label={`자산 배분 합계 ${total}%`}
        className="mx-auto"
      >
        <span className="text-caption text-text-3 md:hidden">합계</span>
        <output
          aria-live="polite"
          className={`text-title md:hidden ${complete ? 'text-text-1' : 'text-error-text'}`}
        >
          {total}%
        </output>
      </DonutChart>
      <dl className="space-y-2">
        {assets.map((asset) => (
          <div
            key={asset.key}
            className="flex items-center justify-between gap-3 text-caption sm:text-body"
          >
            <dt className="flex items-center gap-2 text-text-1">
              <span
                aria-hidden="true"
                className="size-2 rounded-sm"
                style={{ backgroundColor: asset.color }}
              />
              {asset.label} {allocation[asset.key]}%
            </dt>
            <dd className="font-semibold text-text-2">
              100원 중 {allocation[asset.key]}원
            </dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-border pt-3 font-bold text-text-1">
          <dt>합계</dt>
          <dd className={complete ? '' : 'text-error-text'}>{total}%</dd>
        </div>
      </dl>
    </Card>
  );
}

/**
 * 한 상황의 배분 입력. 상황이 바뀌면 key로 다시 마운트해 그 상황의 임시 저장에서 시작한다.
 */
function SituationForm({
  situation,
  situations,
  clearedCodes,
  totalStages,
  previous,
  cleared,
  userId,
  onMove,
  onSubmit,
}: {
  situation: Chapter2Situation;
  /** 전체 상황 목록. 드롭다운에서 마친 상황으로 되돌아갈 때 쓴다. */
  situations: Chapter2Situation[];
  /** 이미 마친 상황들의 코드. */
  clearedCodes: string[];
  totalStages: number;
  /** 목록에서 바로 앞 상황. 첫 상황이면 null이고 이전 버튼은 Chapter 1 마지막 화면으로 간다. */
  previous: Chapter2Situation | null;
  /** 이미 마친 상황을 다시 푸는 중인지. */
  cleared: boolean;
  userId: number | undefined;
  onMove: (code: string) => void;
  onSubmit: (allocation: Allocation, reasons: string[]) => void;
}) {
  // 마친 상황을 다시 보는 중이면 원래 풀던 자리로 돌아갈 길도 열어 둔다.
  const inProgress = currentSituation(situations, clearedCodes);
  const [saved] = useState(() => readChapter2Draft(userId, situation.code));
  const [allocation, setAllocation] = useState<Allocation>(
    saved?.allocation ?? initialChapter2Allocation,
  );
  // 배분과 마찬가지로 이유도 고른 것 없이 시작한다.
  const [selectedReasons, setSelectedReasons] = useState<string[]>(
    saved?.selectedReasons ?? [],
  );
  const [customReasons, setCustomReasons] = useState<string[]>(
    saved?.customReasons ?? [],
  );
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const total = Object.values(allocation).reduce(
    (sum, value) => sum + value,
    0,
  );
  const canContinue = total === 100 && selectedReasons.length > 0;

  useEffect(() => {
    writeChapter2Draft(userId, situation.code, {
      allocation,
      selectedReasons,
      customReasons,
    });
  }, [allocation, customReasons, selectedReasons, situation.code, userId]);

  const updateAllocation = (key: AssetKey, value: number) =>
    setAllocation((current) => ({
      ...current,
      [key]: clampPercentage(value),
    }));

  const toggleReason = (reason: string) =>
    setSelectedReasons((current) =>
      current.includes(reason)
        ? current.filter((item) => item !== reason)
        : [...current, reason],
    );

  const addCustomReason = () => {
    const reason = draft.trim();
    if (!reason) return;
    if (![...reasons, ...customReasons].includes(reason))
      setCustomReasons((current) => [...current, reason]);
    setSelectedReasons((current) =>
      current.includes(reason) ? current : [...current, reason],
    );
    setDraft('');
    setCustomOpen(false);
  };

  return (
    <>
      <Card className="space-y-5 p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-caption">
          <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
            학습 상황 {situation.stage} / {totalStages}
          </span>
          {/* 마친 상황과 지금 풀고 있는 상황만 담는다. 그 뒤 상황은 아직 열지 않는다. */}
          <label>
            <span className="sr-only">학습 상황 선택</span>
            <select
              value={situation.code}
              onChange={(event) => onMove(event.target.value)}
              className="min-h-touch rounded-control border border-border bg-card px-2 font-semibold text-text-1"
            >
              {situations
                .filter(
                  (item) =>
                    item.code === situation.code ||
                    clearedCodes.includes(item.code) ||
                    item.code === inProgress?.code,
                )
                .map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.title}
                  </option>
                ))}
            </select>
          </label>
          {cleared && (
            <span className="rounded-md bg-tint px-2 py-1 font-bold text-primary-hover">
              마친 상황 · 다시 풀기
            </span>
          )}
        </div>
        <h2 className="text-title text-text-1">{situation.title}</h2>
        <section aria-labelledby="known-conditions" className="space-y-2">
          <h3
            id="known-conditions"
            className="text-body font-bold text-primary-hover"
          >
            확인된 현재 조건
          </h3>
          <div className="grid gap-2 md:grid-cols-2">
            {situation.conditions.map((condition) => (
              <p
                key={condition}
                className="rounded-control border border-tint-border bg-tint-weak p-4 text-center text-lg"
              >
                {condition}
              </p>
            ))}
          </div>
        </section>
        <section
          aria-labelledby="influence-title"
          className="space-y-3 border-t border-border pt-5"
        >
          <h3 id="influence-title" className="text-body font-bold text-text-2">
            조건은 경로를 만들지만 결과를 확정하지 않아요
          </h3>
          <div className="hidden overflow-hidden rounded-control border border-border md:block">
            <table className="w-full border-collapse text-left text-lg">
              <thead className="bg-surface-1 text-text-1">
                <tr>
                  <th className="w-1/4 p-3 font-semibold">조건</th>
                  <th className="p-3 font-semibold">가능한 영향 경로</th>
                </tr>
              </thead>
              <tbody>
                {situation.influencePaths.map((item) => (
                  <tr key={item.condition} className="border-t border-border">
                    <th className="p-3 font-semibold text-text-1">
                      {item.condition}
                    </th>
                    <td className="p-3">{item.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {situation.influencePaths.map((item) => (
              <article
                key={item.condition}
                className="overflow-hidden rounded-control border border-border"
              >
                <h4 className="bg-surface-1 px-4 py-3 font-semibold text-text-1">
                  {item.condition}
                </h4>
                <p className="p-4 text-lg">{item.path}</p>
              </article>
            ))}
          </div>
        </section>
        <p className="border-t border-border pt-4 text-lg font-semibold text-text-1">
          확인된 조건과 가능한 영향 경로를 읽은 뒤, 전체 돈 100원을 각 자산에
          나눠보세요.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <Card className="space-y-6 p-5 sm:p-8 lg:col-start-1 lg:row-start-1">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                자산 배분
              </span>
              <span className="text-text-4">완료 조건 · 합계 정확히 100%</span>
            </div>
            <h2 className="text-subtitle text-text-1">자산 비중 설정</h2>
            <p className="text-body text-text-2">
              막대나 숫자로 조절해요 · 각 자산 0~100% · 1% 단위
            </p>
            <p className="text-body text-text-2">
              25%는 전체 100원 중 25원을 이 자산에 두는 것과 같아요. 비중이
              클수록 그 자산의 움직임이 전체 결과에 미치는 영향도 커질 수
              있어요.
            </p>
          </div>
          <div className="space-y-7">
            {assets.map((asset) => (
              <div key={asset.key} className="space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="flex items-center gap-2 font-bold text-text-1">
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-sm"
                        style={{ backgroundColor: asset.color }}
                      />
                      {asset.label}
                    </h3>
                    <p className="mt-1 text-caption text-text-3">
                      {asset.description}
                    </p>
                  </div>
                  <label className="flex min-h-touch w-28 shrink-0 items-center rounded-control border border-border bg-card px-3">
                    <span className="sr-only">
                      {asset.label} 비중 숫자 입력
                    </span>
                    <input
                      aria-label={`${asset.label} 비중 숫자 입력`}
                      // number 입력은 '0' 뒤에 이어 쓰면 '0100'이 그대로 남는다.
                      // 숫자만 남겨 값으로 바꾸면 앞자리 0이 사라지고 100으로 읽힌다.
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={String(allocation[asset.key])}
                      onChange={(event) =>
                        updateAllocation(
                          asset.key,
                          Number(event.target.value.replace(/\D/g, '') || 0),
                        )
                      }
                      className="min-w-0 flex-1 bg-transparent text-right font-bold text-text-1 outline-none"
                    />
                    <span aria-hidden="true" className="ml-1 text-text-3">
                      %
                    </span>
                  </label>
                </div>
                <input
                  aria-label={`${asset.label} 비중`}
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={allocation[asset.key]}
                  onChange={(event) =>
                    updateAllocation(asset.key, event.target.valueAsNumber)
                  }
                  className="allocation-range w-full"
                  style={
                    {
                      '--range-value': `${allocation[asset.key]}%`,
                      color: asset.color,
                    } as CSSProperties
                  }
                />
              </div>
            ))}
          </div>
        </Card>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <AllocationSummary allocation={allocation} total={total} />
          <nav
            aria-label="Chapter 2 학습 이동"
            className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
          >
            <div className="mx-auto flex max-w-[75rem] gap-3 lg:flex-col">
              <Link
                to={
                  previous
                    ? situationPath(previous.code)
                    : '/learning/chapters/1/C1-31'
                }
                className={buttonClassName({
                  variant: 'secondary',
                  className: 'px-4 lg:w-full',
                })}
              >
                <span className="md:hidden">
                  ← {previous ? '이전 상황' : '이전 학습'}
                </span>
                <span className="hidden md:inline">
                  {previous ? '이전 상황으로' : '이전 학습으로'}
                </span>
              </Link>
              <Button
                className="min-w-0 flex-1 lg:w-full lg:flex-none"
                disabled={!canContinue}
                onClick={() => onSubmit(allocation, selectedReasons)}
              >
                배분 결과 확인하기
              </Button>
            </div>
            {!canContinue && (
              <p className="mt-2 text-center text-caption text-error-text">
                {total !== 100
                  ? `합계를 100%로 맞춰 주세요. 현재 ${total}%입니다.`
                  : '이유를 하나 이상 선택해 주세요.'}
              </p>
            )}
          </nav>

          <Card className="text-body text-text-2">
            이 상황과 결과는 자산배분의 원리를 연습하기 위해 단순화한 교육용
            예시입니다. 실제 시장 데이터가 아니라 상황에서 일반적으로 기대되는
            방향을 숫자로 옮긴 값이며, 개인에게 적합한 비중이나 정답 비중을
            제공하지 않습니다.
          </Card>
        </aside>

        <Card className="space-y-4 p-5 sm:p-8 lg:col-start-1 lg:row-start-2">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                선택 이유
              </span>
            </div>
            <h2 className="text-subtitle text-text-1">
              숫자 옆에 이유를 남겨요{' '}
              <span className="text-caption text-error">필수</span>
            </h2>
            <p className="text-body text-text-2">
              이유는 정답 판정이나 투자성향 분류에 사용하지 않아요. 자유롭게
              여러 개를 골라도 되고 직접 입력해도 돼요.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {[...reasons, ...customReasons].map((reason) => {
              const selected = selectedReasons.includes(reason);
              return (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleReason(reason)}
                  className={`min-h-touch rounded-control border px-4 text-left text-body transition-colors sm:rounded-full ${selected ? 'border-primary bg-tint text-primary-hover' : 'border-border bg-card text-text-1 hover:bg-surface-1'}`}
                >
                  <span aria-hidden="true" className="mr-2 sm:hidden">
                    {selected ? '✓' : '○'}
                  </span>
                  {reason}
                </button>
              );
            })}
            {!customOpen && (
              <button
                type="button"
                onClick={() => setCustomOpen(true)}
                className="min-h-touch rounded-control border border-dashed border-border-strong px-4 text-left text-body text-text-2 sm:rounded-full"
              >
                + 직접 입력
              </button>
            )}
          </div>
          {customOpen && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="flex-1">
                <span className="sr-only">배분 이유 직접 입력</span>
                <input
                  autoFocus
                  value={draft}
                  maxLength={300}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                      addCustomReason();
                  }}
                  placeholder="이유를 직접 적어 주세요"
                  className="min-h-touch w-full rounded-control border border-border bg-card px-4 text-body text-text-1"
                />
              </label>
              <Button disabled={!draft.trim()} onClick={addCustomReason}>
                추가
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft('');
                  setCustomOpen(false);
                }}
              >
                취소
              </Button>
            </div>
          )}
          <p
            aria-live="polite"
            className={`text-body ${selectedReasons.length ? 'text-text-2' : 'text-error-text'}`}
          >
            {selectedReasons.length
              ? `선택한 이유 ${selectedReasons.length}개 · 다시 누르면 해제할 수 있어요`
              : '이유를 하나 이상 선택하면 결과를 확인할 수 있어요'}
          </p>
        </Card>
      </div>
    </>
  );
}

export default function Chapter2AllocationPage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const heading = useRef<HTMLHeadingElement>(null);
  const [query, setQuery] = useState<SituationsQuery>({
    status: 'loading',
    items: [],
  });
  const [retry, setRetry] = useState(0);

  const { situationCode } = useParams();
  const cleared = readClearedSituations(session?.userId);
  // 주소로 상황을 고르면 그 상황을, 없으면 아직 마치지 않은 첫 상황을 연다.
  // 마친 상황도 주소로 다시 열 수 있어 같은 문제를 다시 풀 수 있다.
  const requested =
    situationCode === undefined
      ? undefined
      : query.items.find((item) => item.code === situationCode);
  const situation = requested ?? currentSituation(query.items, cleared);
  const unknownCode =
    situationCode !== undefined &&
    query.status === 'success' &&
    requested === undefined;
  const gate = useChapterGate((status) => isChapterUnlocked(status, 2));
  const { status } = useLearningStatus();
  // 상황별 클리어는 이 브라우저에만 남는다. 서버가 수료라고 하면 상황 이동과 다시 풀기 표시는
  // 네 상황을 모두 마친 것으로 본다. 코드 없이 들어올 때 여는 상황은 위 기록을 그대로 따른다.
  const menuCleared =
    status && isChapterCompleted(status, 2)
      ? query.items.map((item) => item.code)
      : cleared;

  useEffect(() => {
    const controller = new AbortController();
    getChapter2Situations(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setQuery({ status: 'success', items });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setQuery({
          status: 'error',
          items: [],
          error:
            error instanceof Error
              ? error.message
              : '학습 상황을 불러오지 못했습니다.',
        });
      });
    return () => controller.abort();
  }, [retry]);

  // 가드가 끝나 제목이 그려진 뒤, 그리고 목록에서 다른 상황을 고른 뒤에 포커스를 옮긴다.
  useEffect(() => {
    if (gate) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [gate, situationCode]);

  if (gate) return gate;
  // 목록에 없는 코드로 들어오면 기본 상황으로 되돌린다.
  if (unknownCode) return <Navigate to={situationPath()} replace />;

  const stageLabel = situation
    ? `상황 ${situation.stage} / ${query.items.length}`
    : '';

  return (
    <section
      className="mx-auto max-w-[75rem] space-y-6 pb-28 text-text-1 lg:pb-0"
      aria-labelledby="chapter2-title"
    >
      <div className="space-y-5">
        <ChapterBreadcrumb current={2} />
        {situation && (
          <LearningTutor
            target={{ mode: 'C2_PRE', situation: situation.code }}
            label={situation.title}
          />
        )}
        {situation && (
          <div className="-mx-[var(--page-gutter)] -mt-6 space-y-3 border-b border-border bg-card px-[var(--page-gutter)] py-4 md:hidden">
            <div className="flex items-center justify-between gap-3 text-caption">
              <p>
                <strong className="text-primary-hover">CHAPTER 2</strong>
                <span className="ml-2 text-text-3">자산 배분 연습</span>
              </p>
              <strong className="text-primary-hover">{stageLabel}</strong>
            </div>
            <Progress
              value={situation.stage}
              max={query.items.length}
              label={stageLabel}
              showLabel={false}
              showValue={false}
            />
          </div>
        )}
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <h1
            id="chapter2-title"
            ref={heading}
            tabIndex={-1}
            className="text-display text-text-1 outline-none"
          >
            전체 돈 100원을 각 자산에 나눠보세요
          </h1>
          {situation && (
            <Progress
              value={situation.stage}
              max={query.items.length}
              label={stageLabel}
              className="hidden w-full md:block md:max-w-[16.25rem]"
            />
          )}
        </div>
      </div>

      {query.status === 'loading' && (
        <Card className="flex items-center gap-3 text-caption text-text-3">
          <Spinner label="학습 상황 조회 중" />
          <p>학습 상황을 불러오는 중이에요.</p>
        </Card>
      )}

      {query.status === 'error' && (
        <ErrorState
          title="학습 상황 조회 실패"
          description={query.error}
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setQuery({ status: 'loading', items: [] });
                setRetry((value) => value + 1);
              }}
            >
              다시 조회
            </Button>
          }
        />
      )}

      {situation && (
        <SituationForm
          key={situation.code}
          situation={situation}
          situations={query.items}
          clearedCodes={menuCleared}
          onMove={(code) => void navigate(situationPath(code))}
          totalStages={query.items.length}
          previous={previousSituation(query.items, situation.code)}
          cleared={menuCleared.includes(situation.code)}
          userId={session?.userId}
          onSubmit={(allocation, reasons) =>
            void navigate('/learning/chapters/2/compare', {
              state: { situation: situation.code, allocation, reasons },
            })
          }
        />
      )}
    </section>
  );
}
