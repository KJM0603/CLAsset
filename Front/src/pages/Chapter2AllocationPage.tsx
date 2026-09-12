import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Progress from '@/components/ui/Progress';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';

const assets = [
  {
    key: 'stock',
    label: '주식',
    color: '#1b64da',
    description:
      '기업 성장과 배당에 참여해요. 큰 가격 변동과 손실 가능성을 함께 감수해요.',
  },
  {
    key: 'bond',
    label: '채권',
    color: '#46b6de',
    description:
      '이자와 상환을 약속받아요. 금리·신용·물가·유동성 위험이 함께 있어요.',
  },
  {
    key: 'gold',
    label: '금',
    color: '#f2c66d',
    description:
      '이자와 배당이 없어요. 국제 금가격·환율·수급에 따라 결과가 달라질 수 있어요.',
  },
  {
    key: 'cash',
    label: '현금',
    color: '#12a15d',
    description:
      '바로 쓸 수 있는 여유가 돼요. 물가가 오르면 구매력이 줄 수 있어요.',
  },
] as const;

type AssetKey = (typeof assets)[number]['key'];
type Allocation = Record<AssetKey, number>;

const initialAllocation: Allocation = {
  stock: 40,
  bond: 30,
  gold: 10,
  cash: 20,
};

const reasons = [
  '기업 성장과 배당에 참여할 몫을 두었다',
  '이자와 상환 약속이 있는 자산을 함께 담았다',
  '국제 금가격·환율과 연결되는 자산을 일부 담았다',
  '바로 사용할 수 있는 현금성 몫을 남겼다',
  '한 자산에 대한 집중을 줄이려 했다',
  '금리·물가·경기 조건의 불확실성을 고려했다',
] as const;

const initialReasons = [reasons[1], reasons[4]];
const DRAFT_KEY_PREFIX = 'classet.learning.chapter2-allocation';

const influencePaths = [
  {
    condition: '높은 시장금리',
    path: '기존 고정금리 채권 가격 부담, 새 이자기회 증가 가능',
    factor: '만기·신용·향후 금리 기대',
  },
  {
    condition: '높은 차입비용',
    path: '기업의 투자와 이익에 부담 가능',
    factor: '실제 실적·가격 전가·이미 반영된 기대',
  },
  {
    condition: '물가 불확실성',
    path: '현금과 고정 현금흐름의 구매력 변화',
    factor: '명목금리·실질 구매력·정책 대응',
  },
] as const;

function clampPercentage(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

interface AllocationDraft {
  allocation: Allocation;
  selectedReasons: string[];
  customReasons: string[];
}

function draftKey(userId: number) {
  return `${DRAFT_KEY_PREFIX}.${userId}`;
}

function isAllocation(value: unknown): value is Allocation {
  if (typeof value !== 'object' || value === null) return false;
  const allocation = value as Partial<Allocation>;
  return assets.every((asset) => {
    const percentage = allocation[asset.key];
    return (
      typeof percentage === 'number' &&
      Number.isInteger(percentage) &&
      percentage >= 0 &&
      percentage <= 100
    );
  });
}

function readDraft(userId: number | undefined): AllocationDraft | null {
  if (userId === undefined || typeof window === 'undefined') return null;
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(draftKey(userId)) ?? 'null',
    );
    if (typeof value !== 'object' || value === null) return null;
    const draft = value as Partial<AllocationDraft>;
    if (
      !isAllocation(draft.allocation) ||
      !Array.isArray(draft.selectedReasons) ||
      !draft.selectedReasons.every((reason) => typeof reason === 'string') ||
      !Array.isArray(draft.customReasons) ||
      !draft.customReasons.every((reason) => typeof reason === 'string')
    )
      return null;
    return draft as AllocationDraft;
  } catch {
    return null;
  }
}

function writeDraft(userId: number | undefined, draft: AllocationDraft) {
  if (userId === undefined || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(draftKey(userId), JSON.stringify(draft));
  } catch {
    // ponytail: 서버 저장 API가 생기면 이 임시 탭 저장을 교체한다.
  }
}

function AllocationSummary({
  allocation,
  total,
}: {
  allocation: Allocation;
  total: number;
}) {
  const scale = total > 100 ? 100 / total : 1;
  const donutData = assets.reduce(
    (result, asset) => {
      const end = result.end + allocation[asset.key] * scale;
      return {
        end,
        segments: [...result.segments, `${asset.color} ${result.end}% ${end}%`],
      };
    },
    { end: 0, segments: [] as string[] },
  );
  const donut = `conic-gradient(${donutData.segments.join(', ')}, #eef1f4 ${Math.min(donutData.end, 100)}% 100%)`;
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
      <div
        role="img"
        aria-label={`자산 배분 합계 ${total}%`}
        className="mx-auto size-40 rounded-full md:size-36"
        style={{ background: donut }}
      >
        <div className="relative left-1/2 top-1/2 flex size-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full bg-card md:size-20">
          <span className="text-caption text-text-3 md:hidden">합계</span>
          <output
            aria-live="polite"
            className={`text-title md:hidden ${complete ? 'text-text-1' : 'text-error-text'}`}
          >
            {total}%
          </output>
        </div>
      </div>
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

export default function Chapter2AllocationPage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const heading = useRef<HTMLHeadingElement>(null);
  const [savedDraft] = useState(() => readDraft(session?.userId));
  const [allocation, setAllocation] = useState<Allocation>(
    savedDraft?.allocation ?? initialAllocation,
  );
  const [selectedReasons, setSelectedReasons] = useState<string[]>(
    savedDraft?.selectedReasons ?? initialReasons,
  );
  const [customReasons, setCustomReasons] = useState<string[]>(
    savedDraft?.customReasons ?? [],
  );
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const total = Object.values(allocation).reduce(
    (sum, value) => sum + value,
    0,
  );
  const canContinue = total === 100 && selectedReasons.length > 0;

  useEffect(() => {
    writeDraft(session?.userId, {
      allocation,
      selectedReasons,
      customReasons,
    });
  }, [allocation, customReasons, selectedReasons, session?.userId]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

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
    <section
      className="mx-auto max-w-[75rem] space-y-6 pb-28 lg:pb-0"
      aria-labelledby="chapter2-title"
    >
      <div className="space-y-5">
        <ol
          aria-label="학습 단계"
          className="hidden items-center gap-3 text-caption font-semibold md:flex"
        >
          <li className="text-success-text">✓ Chapter 1 기초 언어</li>
          <li aria-hidden="true" className="h-px flex-1 bg-border" />
          <li aria-current="step" className="text-primary-hover">
            2 Chapter 2 자산 배분
          </li>
          <li aria-hidden="true" className="h-px flex-1 bg-border" />
          <li className="text-text-disabled">3 Chapter 3 전략 확정</li>
        </ol>
        <div className="-mx-[var(--page-gutter)] -mt-6 space-y-3 border-b border-border bg-card px-[var(--page-gutter)] py-4 md:hidden">
          <div className="flex items-center justify-between gap-3 text-caption">
            <p>
              <strong className="text-primary-hover">CHAPTER 2</strong>
              <span className="ml-2 text-text-3">자산 배분 연습</span>
            </p>
            <strong className="text-primary-hover">1–6 / 10</strong>
          </div>
          <Progress
            value={6}
            max={10}
            label="Chapter 2 학습 화면 1–6 / 10"
            showLabel={false}
            showValue={false}
          />
        </div>
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <h1
            id="chapter2-title"
            ref={heading}
            tabIndex={-1}
            className="text-display text-text-1 outline-none"
          >
            전체 돈 100%를 네 자산에 나눠보세요
          </h1>
          <Progress
            value={6}
            max={10}
            label="Chapter 2 학습 화면 1–6 / 10"
            className="hidden w-full md:block md:max-w-[16.25rem]"
          />
        </div>
      </div>

      <Card className="space-y-5 p-5 sm:p-8">
        <div className="hidden flex-wrap items-center gap-2 text-caption md:flex">
          <span className="font-semibold text-text-4">
            C2-01 · C2-02 · C2-03 · C2-04
          </span>
          <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
            학습 상황
          </span>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <section aria-labelledby="known-conditions" className="space-y-2">
            <h2
              id="known-conditions"
              className="text-caption font-bold text-primary-hover"
            >
              확인된 현재 조건
            </h2>
            <p className="rounded-control border border-tint-border bg-tint-weak p-4">
              시장금리가 이전보다 높은 수준에 있습니다.
            </p>
            <p className="rounded-control border border-tint-border bg-tint-weak p-4">
              주식시장의 가격 변동이 커진 상태입니다.
            </p>
          </section>
          <section aria-labelledby="unknown-conditions" className="space-y-2">
            <h2
              id="unknown-conditions"
              className="text-caption font-bold text-text-4"
            >
              아직 모르는 것
            </h2>
            <p className="rounded-control border border-dashed border-border-strong bg-surface-1 p-4">
              물가상승률이 둔화되는 모습은 있으나 앞으로의 속도는 불확실합니다.
            </p>
            <p className="rounded-control border border-dashed border-border-strong bg-surface-1 p-4">
              앞으로 금리·경기·환율·자산가격이 어느 방향으로 움직일지는 알 수
              없습니다.
            </p>
          </section>
        </div>
        <section
          aria-labelledby="influence-title"
          className="space-y-3 border-t border-border pt-5"
        >
          <h2
            id="influence-title"
            className="text-caption font-bold text-text-3"
          >
            조건은 경로를 만들지만 결과를 확정하지 않아요
          </h2>
          <div className="hidden overflow-hidden rounded-control border border-border md:block">
            <table className="w-full border-collapse text-left text-caption">
              <thead className="bg-surface-1 text-text-2">
                <tr>
                  <th className="p-3 font-semibold">조건</th>
                  <th className="p-3 font-semibold">가능한 영향 경로</th>
                  <th className="p-3 font-semibold">함께 확인할 다른 요인</th>
                </tr>
              </thead>
              <tbody>
                {influencePaths.map((item) => (
                  <tr key={item.condition} className="border-t border-border">
                    <th className="p-3 font-semibold text-text-1">
                      {item.condition}
                    </th>
                    <td className="p-3">{item.path}</td>
                    <td className="p-3 text-text-3">{item.factor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 md:hidden">
            {influencePaths.map((item) => (
              <article
                key={item.condition}
                className="overflow-hidden rounded-control border border-border"
              >
                <h3 className="bg-surface-1 px-4 py-3 font-semibold text-text-1">
                  {item.condition}
                </h3>
                <dl className="divide-y divide-border text-caption">
                  <div className="p-4">
                    <dt className="mb-1 text-text-4">가능한 영향 경로</dt>
                    <dd>{item.path}</dd>
                  </div>
                  <div className="p-4">
                    <dt className="mb-1 text-text-4">함께 확인할 다른 요인</dt>
                    <dd>{item.factor}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
        <p className="border-t border-border pt-4 font-semibold text-text-1">
          확인된 조건과 아직 모르는 것을 나눈 뒤, 전체 돈 100%를 네 자산에
          나눠보세요.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <Card className="space-y-6 p-5 sm:p-8 lg:col-start-1 lg:row-start-1">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="font-semibold text-text-4">C2-05</span>
              <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                자산 배분
              </span>
              <span className="text-text-4">완료 조건 · 합계 정확히 100%</span>
            </div>
            <h2 className="text-subtitle text-text-1">자산 비중 설정</h2>
            <p className="text-caption text-text-3">
              막대나 숫자로 조절해요 · 각 자산 0~100% · 1% 단위
            </p>
            <p className="text-caption text-text-3">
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
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={allocation[asset.key]}
                      onChange={(event) =>
                        updateAllocation(asset.key, event.target.valueAsNumber)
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
          <Card className="hidden text-caption text-text-3 lg:block">
            합계가 정확히 100%가 되고 선택 이유가 하나 이상 있으면{' '}
            <strong className="text-text-1">배분 결과 확인하기</strong>가
            활성화돼요.
          </Card>
        </aside>

        <Card className="space-y-4 p-5 sm:p-8 lg:col-start-1 lg:row-start-2">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="font-semibold text-text-4">C2-06</span>
              <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                선택 이유
              </span>
              <span className="text-text-4">완료 조건 · 이유 한 개 이상</span>
            </div>
            <h2 className="text-subtitle text-text-1">
              숫자 옆에 이유를 남겨요{' '}
              <span className="text-caption text-error">필수</span>
            </h2>
            <p className="text-caption text-text-3">
              여러 개를 골라도 되고 직접 입력해도 돼요. 이유는 정답 판정이나
              투자성향 분류에 사용하지 않아요.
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
                  className={`min-h-touch rounded-control border px-4 text-left text-caption transition-colors sm:rounded-full ${selected ? 'border-primary bg-tint text-primary-hover' : 'border-border bg-card text-text-2 hover:bg-surface-1'}`}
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
                className="min-h-touch rounded-control border border-dashed border-border-strong px-4 text-left text-caption text-text-3 sm:rounded-full"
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
            className={`text-caption ${selectedReasons.length ? 'text-text-3' : 'text-error-text'}`}
          >
            {selectedReasons.length
              ? `선택한 이유 ${selectedReasons.length}개 · 다시 누르면 해제할 수 있어요`
              : '이유를 하나 이상 선택하면 결과를 확인할 수 있어요'}
          </p>
        </Card>
      </div>

      <Card className="text-caption text-text-3">
        이 상황과 결과는 자산배분의 원리를 연습하기 위해 단순화한 교육용
        예시입니다. 실제 과거 투자 결과나 미래 예측이 아니며, 개인에게 적합한
        비중이나 정답 비중을 제공하지 않습니다.
      </Card>

      <nav
        aria-label="Chapter 2 학습 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
      >
        <div className="mx-auto flex max-w-[75rem] gap-3 lg:justify-end">
          <Link
            to="/learning/chapters/1/complete"
            className={buttonClassName({
              variant: 'secondary',
              className: 'px-4',
            })}
          >
            <span className="md:hidden">← 이전 학습</span>
            <span className="hidden md:inline">이전 학습으로</span>
          </Link>
          <Button
            className="min-w-0 flex-1 lg:flex-none"
            disabled={!canContinue}
            onClick={() =>
              void navigate('/learning/chapters/2/compare', {
                state: { allocation, reasons: selectedReasons },
              })
            }
          >
            배분 결과 확인하기
          </Button>
        </div>
        {!canContinue && (
          <p className="mt-2 text-center text-caption text-error-text lg:text-right">
            {total !== 100
              ? `합계를 100%로 맞춰 주세요. 현재 ${total}%입니다.`
              : '이유를 하나 이상 선택해 주세요.'}
          </p>
        )}
      </nav>
    </section>
  );
}
