import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DatePicker from '@/components/ui/DatePicker';
import InlineFieldError from '@/components/ui/InlineFieldError';
import Input from '@/components/ui/Input';
import Pager, {
  CARDS_PER_PAGE,
  SortToggle,
} from '@/components/ui/ListControls';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import AssetPickerDialog from '@/features/rehearsal/AssetPickerDialog';
import stage1Manual from '@/assets/rehearsal/reh-stage1-manual.png';
import stage1Vault from '@/assets/rehearsal/reh-stage1-vault.png';
import stage2Manual from '@/assets/rehearsal/reh-stage2-manual.png';
import stage2Vault from '@/assets/rehearsal/reh-stage2-vault.png';
import stage3Manual from '@/assets/rehearsal/reh-stage3-manual.png';
import stage3Vault from '@/assets/rehearsal/reh-stage3-vault.png';
import stage4Manual from '@/assets/rehearsal/reh-stage4-manual.png';
import stage4Vault from '@/assets/rehearsal/reh-stage4-vault.png';
import { chapter2Assets } from '@/features/learning/chapter2Draft';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import {
  EMPTY_LEARNING_STATUS,
  completedChapterCount,
} from '@/features/learning/learningStatus';
import {
  getArchiveList,
  loadArchivePortfolio,
  runBacktest,
} from '@/features/rehearsal/api';
import {
  formFromArchive,
  initialForm,
  isValidDate,
  minimumEndDate,
  normalizeAmountInput,
  parseAmount,
  REBALANCING_OPTIONS,
  REHEARSAL_POLICY,
  rebalancingDescription,
  rebalancingLabel,
  toBacktestRequest,
  validateForm,
  type AllocationRow,
} from '@/features/rehearsal/rehearsalForm';
import {
  addCalendarYears,
  QUICK_PERIOD_YEARS,
} from '@/features/rehearsal/rehearsalDate';
import { percent } from '@/features/rehearsal/format';
import DonutChart from '@/components/ui/chart/DonutChart';
import { assetChartColors } from '@/components/ui/chart/chartColors';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import { useRehearsalAssets } from '@/features/rehearsal/useRehearsalAssets';
import type {
  ArchivePortfolioSummary,
  AssetType,
  RebalancingPolicy,
} from '@/features/rehearsal/types';

const money = new Intl.NumberFormat('ko-KR');

/** 서버 목록은 저장 일시 역순이다. 기간·이름순만 화면에서 다시 정렬한다. */
type ArchiveSortKey = 'saved' | 'period' | 'title';

const archiveSortOptions: Array<{ key: ArchiveSortKey; label: string }> = [
  { key: 'saved', label: '저장순' },
  { key: 'period', label: '기간순' },
  { key: 'title', label: '이름순' },
];

/** 기간순은 최근 시작한 전략부터, 이름순은 한글 사전 순이다. */
function sortArchive(
  items: ArchivePortfolioSummary[],
  sort: ArchiveSortKey,
): ArchivePortfolioSummary[] {
  if (sort === 'period')
    return [...items].sort((a, b) => b.startDate.localeCompare(a.startDate));
  if (sort === 'title')
    return [...items].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  return items;
}
const STAGE_CHARACTERS = [
  { name: '알', manual: stage1Manual, vault: stage1Vault },
  { name: '작은 개미', manual: stage2Manual, vault: stage2Vault },
  { name: '일개미', manual: stage3Manual, vault: stage3Vault },
  { name: '여왕개미', manual: stage4Manual, vault: stage4Vault },
] as const;

function StepTitle({ number, children }: { number: number; children: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-7 items-center justify-center rounded-lg bg-tint text-caption font-bold text-primary-hover">
        {number}
      </span>
      <h2 className="text-title text-text-1">{children}</h2>
    </div>
  );
}
/**
 * 리밸런싱 주기 선택 칩. 빠른 기간 설정 칩과 같은 모양이고, 배타 선택이라 radio 의미론을 쓴다.
 * 선택 스타일은 aria-checked가 아니라 aria-pressed 변형 클래스에 있어 두 속성을 함께 둔다.
 */
function RebalancingChips({
  value,
  onChange,
}: {
  value: RebalancingPolicy;
  onChange: (value: RebalancingPolicy) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="리밸런싱 주기"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="mr-1 text-caption text-text-3">리밸런싱 주기</span>
      {REBALANCING_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className="h-9 rounded-full border border-border bg-card px-4 text-caption font-semibold text-text-2 transition-colors hover:border-primary hover:text-primary aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-hover"
        >
          {option.label}
        </button>
      ))}
      <span className="text-caption text-text-3">
        정한 주기마다 오른 자산을 팔고 떨어진 자산을 사서 처음 비중으로
        되돌려요.
      </span>
    </div>
  );
}

/** 주식은 종목으로 따로 고르므로 금액 칸은 채권·금·현금만 둔다. */
const [, ...fixedAssets] = chapter2Assets;

/**
 * 결과 화면의 "다시 설정하기"가 실어 보낸 직전 설정.
 * 만원 단위로 되돌릴 수 없는 값이면 빈 화면으로 시작한다(실행은 다시 하면 된다).
 */
function restoredForm(state: unknown) {
  const portfolio = (state as { portfolio?: unknown } | null)?.portfolio;
  if (typeof portfolio !== 'object' || portfolio === null) return null;
  try {
    return formFromArchive(portfolio as Parameters<typeof formFromArchive>[0]);
  } catch {
    return null;
  }
}

export default function RehearsalPage() {
  const { state: entryState } = useLocation();
  const [restored] = useState(() => restoredForm(entryState));
  const [form, setForm] = useState(() => restored ?? initialForm);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [source, setSource] = useState<'manual' | 'archive'>(
    restored ? 'archive' : 'manual',
  );
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveItems, setArchiveItems] = useState<ArchivePortfolioSummary[]>(
    [],
  );
  const [archiveStatus, setArchiveStatus] = useState<
    'loading' | 'success' | 'error'
  >('loading');
  const [archiveError, setArchiveError] = useState('');
  const [archiveRetry, setArchiveRetry] = useState(0);
  const [archiveLoadingId, setArchiveLoadingId] = useState<number | null>(null);
  const [archiveSort, setArchiveSort] = useState<ArchiveSortKey>('saved');
  const [archivePage, setArchivePage] = useState(1);
  const [pickerType, setPickerType] = useState<AssetType | null>(null);
  // 성장 단계는 홈 지도와 같은 기준(수료한 Chapter 수)이다.
  const { status: learningStatus } = useLearningStatus();
  const stageNumber =
    completedChapterCount(learningStatus ?? EMPTY_LEARNING_STATUS) + 1;
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    getArchiveList(controller.signal)
      .then(({ portfolios }) => {
        if (controller.signal.aborted) return;
        setArchiveItems(portfolios);
        setArchiveStatus('success');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setArchiveError(
          error instanceof Error
            ? error.message
            : '보관함을 불러오지 못했습니다.',
        );
        setArchiveStatus('error');
      });
    return () => controller.abort();
  }, [archiveRetry]);
  const navigate = useNavigate();
  const stageCharacter = STAGE_CHARACTERS[stageNumber - 1];
  const assets = useRehearsalAssets(form.startDate, form.endDate);
  const validation = validateForm(form);
  const amountOf = (value: string) => parseAmount(value) ?? 0;
  const etfAmount = form.rows
    .filter((row) => row.type === 'ETF')
    .reduce((sum, row) => sum + amountOf(row.amountInput), 0);
  const stockAmount = form.rows
    .filter((row) => row.type === 'STOCK')
    .reduce((sum, row) => sum + amountOf(row.amountInput), 0);
  const totalAmount = validation.total;
  const sortedArchive = sortArchive(archiveItems, archiveSort);
  const archivePageCount = Math.max(
    1,
    Math.ceil(sortedArchive.length / CARDS_PER_PAGE),
  );
  // 정렬을 바꿔 쪽 수가 줄면 마지막 쪽을 본다.
  const archiveCurrentPage = Math.min(archivePage, archivePageCount);
  const shownArchive = sortedArchive.slice(
    (archiveCurrentPage - 1) * CARDS_PER_PAGE,
    archiveCurrentPage * CARDS_PER_PAGE,
  );
  const ratio = (amount: number) =>
    totalAmount > 0 ? (amount / totalAmount) * 100 : 0;
  // 도넛과 범례가 같은 순서로 쓰는 자산 구성. ETF·단일종목·채권·금·현금
  const composition = [
    { label: '주식 ETF', value: etfAmount, color: assetChartColors.STOCK },
    {
      label: '주식 단일종목',
      value: stockAmount,
      color: assetChartColors.SINGLE_STOCK,
    },
    {
      label: '채권',
      value: amountOf(form.bondAmount),
      color: assetChartColors.BOND,
    },
    {
      label: '금',
      value: amountOf(form.goldAmount),
      color: assetChartColors.GOLD,
    },
    {
      label: '현금',
      value: amountOf(form.cashAmount),
      color: assetChartColors.CASH,
    },
  ];
  // 목록 조회 전에는 판정하지 않는다. 빈 배열을 "없는 종목"으로 읽으면 보관함에서
  // 막 불러온 전략이 시작일 재조회 동안 잠깐 오류로 보인다.
  const unavailable =
    assets.ready &&
    form.rows.some(
      (row) =>
        !(row.type === 'ETF' ? assets.etf : assets.stocks).items.some(
          (asset) => asset.code === row.code,
        ),
    );
  const issueMessages = Array.from(
    new Set([
      ...Object.values(validation.errors),
      ...(unavailable
        ? ['선택한 기간에 사용할 수 없는 종목을 다시 선택해 주세요.']
        : []),
    ]),
  );
  // 아무것도 만지지 않은 첫 화면에서는 합계 0을 오류로 알리지 않는다.
  const anyTouched = Object.keys(touched).length > 0;
  const showIssues = unavailable || (anyTouched && issueMessages.length > 0);
  const canSubmit =
    validation.valid && assets.ready && !unavailable && !submitting;
  const updateRow = (id: string, patch: Partial<AllocationRow>) =>
    setForm((previous) => ({
      ...previous,
      rows: previous.rows.map((row) =>
        row.id === id ? { ...row, ...patch } : row,
      ),
    }));
  function confirmAssets(type: AssetType, codes: string[]) {
    const query = type === 'ETF' ? assets.etf : assets.stocks;
    setForm((previous) => ({
      ...previous,
      rows: [
        ...previous.rows.filter((row) => row.type !== type),
        ...codes.flatMap((code) => {
          const current = previous.rows.find(
            (row) => row.type === type && row.code === code,
          );
          if (current) return [current];
          const asset = query.items.find((item) => item.code === code);
          return asset
            ? [
                {
                  id: crypto.randomUUID(),
                  type,
                  code: asset.code,
                  name: asset.name,
                  amountInput: '0',
                },
              ]
            : [];
        }),
      ],
    }));
    setPickerType(null);
  }
  async function applyArchive(portfolioId: number) {
    if (archiveLoadingId !== null) return;
    setArchiveLoadingId(portfolioId);
    setArchiveError('');
    try {
      const portfolio = await loadArchivePortfolio(portfolioId);
      if (!mounted.current) return;
      setForm(formFromArchive(portfolio));
      setTouched({});
      setSubmitError(null);
      setSource('archive');
      setArchiveOpen(false);
    } catch (error) {
      if (!mounted.current) return;
      setArchiveError(
        error instanceof Error ? error.message : '전략을 불러오지 못했습니다.',
      );
    } finally {
      if (mounted.current) setArchiveLoadingId(null);
    }
  }
  // 자산 이름이 행 왼쪽에 있으니 입력칸 라벨은 읽히기만 하고 감춘다.
  const field = (asset: (typeof fixedAssets)[number]) => {
    const key = `${asset.key}Amount` as
      'bondAmount' | 'goldAmount' | 'cashAmount';
    return (
      <div
        key={asset.key}
        className="grid items-start gap-3 rounded-control border border-border p-4 sm:grid-cols-[minmax(0,1fr)_12rem]"
      >
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-bold text-text-1">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: asset.color }}
            />
            {asset.label}
          </h3>
          <p className="mt-1 text-body text-text-2">{asset.description}</p>
        </div>
        <Input
          label={`${asset.label} 투자금`}
          labelHidden
          type="text"
          inputMode="numeric"
          suffix="만원"
          required
          value={form[key]}
          errorMessage={touched[key] ? validation.errors[key] : undefined}
          onBlur={() =>
            setTouched((previous) => ({ ...previous, [key]: true }))
          }
          onChange={(event) =>
            setForm((previous) => ({
              ...previous,
              [key]: normalizeAmountInput(event.target.value, previous[key]),
            }))
          }
        />
      </div>
    );
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const execution = await runBacktest(toBacktestRequest(form));
      if (!mounted.current) return;
      if (
        !Number.isSafeInteger(execution.portfolioId) ||
        execution.portfolioId <= 0
      )
        throw new Error('실행 결과를 확인할 수 없습니다.');
      await navigate(`/rehearsal/result/${execution.portfolioId}`, {
        state: { execution },
      });
    } catch (error) {
      if (!mounted.current) return;
      setSubmitError(
        error instanceof ApiError && error.status === 504
          ? '응답 시간이 초과됐어요. 결과가 생성됐을 수 있어 자동으로 다시 실행하지 않습니다. 잠시 후 수동으로 다시 시도해 주세요.'
          : error instanceof Error
            ? error.message
            : '실행하지 못했습니다. 다시 시도해 주세요.',
      );
      if (
        error instanceof ApiError &&
        error.code === 'ASSET_NOT_AVAILABLE_AT_START_DATE'
      )
        assets.retry();
    } finally {
      lock.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }
  function assetFields(type: AssetType) {
    const query = type === 'ETF' ? assets.etf : assets.stocks;
    const label = type === 'ETF' ? 'ETF' : '단일종목';
    return (
      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-3 text-subtitle text-text-1">{label}</legend>
        {!isValidDate(form.startDate) || !isValidDate(form.endDate) ? (
          <p>시작일과 종료일을 선택하면 종목을 조회해요.</p>
        ) : query.status === 'loading' ? (
          <div className="flex items-center gap-2">
            <Spinner label={`${label} 종목 조회 중`} />
            <p>종목을 불러오는 중이에요.</p>
          </div>
        ) : query.status === 'error' ? (
          <ErrorState
            compact
            headingLevel={3}
            title={`${label} 조회 실패`}
            description={query.error}
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={assets.retry}
              >
                다시 조회
              </Button>
            }
          />
        ) : query.items.length === 0 ? (
          <p role="status">
            선택한 기간에 투자 가능한 {label} 종목이 없습니다. 다른 자산에
            배분할 수 있어요.
          </p>
        ) : null}
        {form.rows
          .filter((row) => row.type === type)
          .map((row) => {
            const missing =
              query.status === 'success' &&
              Boolean(row.code) &&
              !query.items.some((asset) => asset.code === row.code);
            const error = missing
              ? '변경된 기간에는 사용할 수 없습니다. 종목을 다시 선택하거나 행을 삭제해 주세요.'
              : touched[`${row.id}-code`]
                ? validation.errors[`${row.id}-code`]
                : undefined;
            return (
              <div
                key={row.id}
                className="rounded-control border border-border p-4"
              >
                {/* 삭제까지 한 줄에 둬야 행 높이가 다른 자산과 같아진다. */}
                <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
                  <div className="min-w-0 py-1">
                    <div className="flex items-center gap-2">
                      <strong className="truncate">{row.name}</strong>
                      <span className="rounded-md bg-tint px-2 py-1 text-caption text-primary-hover">
                        {label}
                      </span>
                    </div>
                    <p className="mt-1 text-caption text-text-3">{row.code}</p>
                    {error && (
                      <p
                        id={`${row.id}-error`}
                        className="mt-2 text-caption text-error-text"
                      >
                        {error}
                      </p>
                    )}
                  </div>
                  <Input
                    label={`${label} 투자금`}
                    type="text"
                    inputMode="numeric"
                    required
                    suffix="만원"
                    value={row.amountInput}
                    onChange={(event) =>
                      updateRow(row.id, {
                        amountInput: normalizeAmountInput(
                          event.target.value,
                          row.amountInput,
                        ),
                      })
                    }
                    onBlur={() =>
                      setTouched((previous) => ({
                        ...previous,
                        [`${row.id}-amount`]: true,
                      }))
                    }
                    errorMessage={
                      touched[`${row.id}-amount`]
                        ? validation.errors[`${row.id}-amount`]
                        : undefined
                    }
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`${row.name || label} 배분 삭제`}
                    size="sm"
                    className="sm:mt-[30.5px]"
                    onClick={() =>
                      setForm((previous) => ({
                        ...previous,
                        rows: previous.rows.filter(
                          (item) => item.id !== row.id,
                        ),
                      }))
                    }
                  >
                    삭제
                  </Button>
                </div>
              </div>
            );
          })}
        <Button
          type="button"
          variant="secondary"
          disabled={
            query.status !== 'success' ||
            !query.items.some(
              (asset) =>
                !form.rows.some(
                  (row) => row.type === type && row.code === asset.code,
                ),
            )
          }
          onClick={() => setPickerType(type)}
        >
          {label} 추가
        </Button>
      </fieldset>
    );
  }
  return (
    <section
      className="min-w-0 space-y-6 pb-20 lg:pb-0"
      aria-labelledby="rehearsal-title"
    >
      <div className="space-y-2">
        <h1 id="rehearsal-title" className="text-display text-text-1">
          과거 시장에서 내 전략을 실험해보세요.
        </h1>
        <p className="text-text-3">
          기간과 자산 구성을 설정하면 수익률, 최대 낙폭, 주요 변동 구간을 확인할
          수 있어요.
        </p>
      </div>
      <form onSubmit={(event) => void submit(event)} noValidate>
        {submitError && (
          <div className="mb-6">
            <ErrorState
              title="전략 실험실 결과를 계산하지 못했어요"
              description={`${submitError} 현재 입력한 설정은 그대로 유지되어 있어요.`}
              action={<Button type="submit">다시 실행하기</Button>}
            />
          </div>
        )}
        {showIssues && (
          <div
            role="alert"
            className="mb-6 flex gap-3 rounded-control border border-error bg-error-bg p-4 text-error-text"
          >
            <span className="font-bold" aria-hidden="true">
              !
            </span>
            <div>
              <strong>입력값 확인 필요 · {issueMessages.length}가지</strong>
              <p className="mt-1 text-caption">{issueMessages.join(' ')}</p>
            </div>
          </div>
        )}
        <Card className="mb-6 space-y-4 p-5 sm:p-6">
          <h2 className="text-title text-text-1">무엇으로 시작할까요</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={source === 'archive'}
              disabled={
                archiveStatus !== 'success' || archiveItems.length === 0
              }
              className={`flex min-h-32 items-center gap-4 rounded-control border p-4 text-left disabled:cursor-not-allowed disabled:opacity-60 sm:gap-5 sm:p-5 ${source === 'archive' ? 'border-primary bg-tint' : 'border-border bg-card'}`}
              onClick={() => setArchiveOpen(true)}
            >
              <img
                src={stageCharacter.vault}
                alt={`${stageCharacter.name} 캐릭터가 보관함에서 저장한 전략을 꺼내는 그림`}
                className="h-20 w-auto shrink-0 object-contain sm:h-38"
              />
              <span className="min-w-0 break-keep">
                <strong className="block text-subtitle">보관함 전략</strong>
                <span className="mt-1 block text-caption text-text-3">
                  {archiveStatus === 'loading'
                    ? '저장한 전략을 확인하는 중이에요.'
                    : archiveItems.length > 0
                      ? `저장한 전략 ${archiveItems.length}개`
                      : '저장한 전략이 없어요.'}
                </span>
              </span>
            </button>
            <button
              type="button"
              aria-pressed={source === 'manual'}
              className={`flex min-h-32 items-center gap-4 rounded-control border p-4 text-left sm:gap-5 sm:p-5 ${source === 'manual' ? 'border-primary bg-tint' : 'border-border bg-card'}`}
              onClick={() => {
                setSource('manual');
                setForm(initialForm);
                setTouched({});
                setSubmitError(null);
              }}
            >
              <img
                src={stageCharacter.manual}
                alt={`${stageCharacter.name} 캐릭터가 비중을 직접 나누는 그림`}
                className="h-20 w-auto shrink-0 object-contain sm:h-38"
              />
              <span className="min-w-0 break-keep">
                <strong className="block text-subtitle">직접 입력하기</strong>
                <span className="mt-1 block text-caption text-text-3">
                  처음부터 직접 입력해요. 학습 이력이 없어도 괜찮아요.
                </span>
              </span>
            </button>
          </div>
          {archiveStatus === 'error' && (
            <ErrorState
              headingLevel={3}
              title="보관함 조회 실패"
              description={archiveError}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setArchiveStatus('loading');
                    setArchiveRetry((value) => value + 1);
                  }}
                >
                  다시 조회
                </Button>
              }
            />
          )}
        </Card>
        <fieldset
          disabled={submitting}
          className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]"
        >
          <legend className="sr-only">전략 실험실 입력</legend>
          <div className="min-w-0 space-y-6">
            <Card className="space-y-4 p-5 sm:p-6">
              <StepTitle number={1}>분석 기간</StepTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePicker
                  label="시작일"
                  value={form.startDate}
                  min={REHEARSAL_POLICY.supportStart}
                  max={REHEARSAL_POLICY.supportEnd}
                  required
                  errorMessage={
                    touched.startDate ? validation.errors.startDate : undefined
                  }
                  onBlur={() =>
                    setTouched((previous) => ({
                      ...previous,
                      startDate: true,
                    }))
                  }
                  onChange={(startDate) =>
                    setForm((previous) => ({ ...previous, startDate }))
                  }
                />
                <DatePicker
                  label="종료일"
                  value={form.endDate}
                  min={REHEARSAL_POLICY.supportStart}
                  max={REHEARSAL_POLICY.supportEnd}
                  required
                  errorMessage={
                    touched.endDate ? validation.errors.endDate : undefined
                  }
                  onBlur={() =>
                    setTouched((previous) => ({
                      ...previous,
                      endDate: true,
                    }))
                  }
                  onChange={(endDate) =>
                    setForm((previous) => ({ ...previous, endDate }))
                  }
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-caption text-text-3">
                  빠른 기간 설정
                </span>
                {QUICK_PERIOD_YEARS.map((years) => {
                  const endDate = addCalendarYears(form.startDate, years);
                  const disabled =
                    !endDate || endDate > REHEARSAL_POLICY.supportEnd;
                  return (
                    <button
                      key={years}
                      type="button"
                      disabled={disabled}
                      aria-pressed={!disabled && form.endDate === endDate}
                      onClick={() => {
                        if (!endDate) return;
                        setForm((previous) => ({ ...previous, endDate }));
                        setTouched((previous) => ({
                          ...previous,
                          endDate: true,
                        }));
                      }}
                      className="h-9 rounded-full border border-border bg-card px-4 text-caption font-semibold text-text-2 transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-text-disabled aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-hover"
                    >
                      {years}년
                    </button>
                  );
                })}
                {/* 1·5·10년 사이 값은 이 두 버튼으로 한 해씩 맞춘다. */}
                {[-1, 1].map((step) => {
                  const endDate = addCalendarYears(form.endDate, step);
                  const disabled =
                    !endDate ||
                    !isValidDate(form.startDate) ||
                    endDate > REHEARSAL_POLICY.supportEnd ||
                    endDate < minimumEndDate(form.startDate);
                  return (
                    <button
                      key={step}
                      type="button"
                      disabled={disabled}
                      aria-label={
                        step > 0
                          ? '분석 기간 1년 늘리기'
                          : '분석 기간 1년 줄이기'
                      }
                      onClick={() => {
                        if (!endDate) return;
                        setForm((previous) => ({ ...previous, endDate }));
                        setTouched((previous) => ({
                          ...previous,
                          endDate: true,
                        }));
                      }}
                      className="h-9 rounded-full border border-border bg-card px-4 text-caption font-semibold text-text-2 transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:bg-surface-1 disabled:text-text-disabled"
                    >
                      {step > 0 ? '+1년' : '−1년'}
                    </button>
                  );
                })}
              </div>
              <RebalancingChips
                value={form.rebalancing}
                onChange={(rebalancing) =>
                  setForm((previous) => ({ ...previous, rebalancing }))
                }
              />
              <div className="rounded-control bg-surface-1 p-4 text-caption leading-relaxed text-text-2">
                종목은 시작일 기준으로 조회하며, 종료일까지 계산 가능한지는
                실행할 때 다시 확인해요.
                <br />
                최소 분석 기간 1년 · 지원 기간{' '}
                {REHEARSAL_POLICY.supportStart.replaceAll('-', '.')} –{' '}
                {REHEARSAL_POLICY.supportEnd.replaceAll('-', '.')}
              </div>
            </Card>
            <Card className="space-y-6 p-5 sm:p-6">
              <StepTitle number={2}>자산별 투자 금액</StepTitle>
              <p className="text-caption text-text-3">
                여기에 입력한 금액을 모두 더한 값이 초기 투자금이 돼요. 최소
                10만원, 최대 100,000만원(10억원)까지 가능해요.
              </p>
              {assetFields('ETF')}
              {assetFields('STOCK')}
              <fieldset className="space-y-4">
                <legend className="mb-3 text-subtitle text-text-1">
                  채권·금·현금
                </legend>
                {fixedAssets.map(field)}
              </fieldset>
            </Card>
            <Card className="space-y-5 p-5 sm:p-6">
              <StepTitle number={3}>운용 조건</StepTitle>
              <p className="text-caption text-text-3">
                투자 방식과 운용 방식은 고정이고, 리밸런싱은 1단계에서 고른
                값이에요.
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: '투자 방식', value: '시작일 일시 투자' },
                  { label: '운용 방식', value: '매수 후 보유' },
                  {
                    label: '리밸런싱',
                    value: rebalancingLabel(form.rebalancing),
                    // 선택값이 바뀌면 한 줄 설명도 같은 칸 안에서 따라 바뀐다.
                    description: rebalancingDescription(form.rebalancing),
                  },
                ].map(({ label, value, description }) => (
                  <div key={label} className="rounded-control bg-surface-1 p-4">
                    <p className="text-caption text-text-3">{label}</p>
                    <p className="mt-1 font-semibold text-text-1">{value}</p>
                    {description && (
                      <p
                        className="mt-2 text-caption leading-relaxed text-text-3"
                        aria-live="polite"
                      >
                        {description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <div className="h-fit space-y-4 lg:sticky lg:top-6">
            <Card className="space-y-4 p-5 sm:p-6" variant="accent">
              <h2 className="text-subtitle text-text-1">설정 요약</h2>
              <div aria-live="polite" className="space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-caption text-text-3">초기 투자금</span>
                  <output
                    aria-label="초기 투자금"
                    className="text-title font-extrabold text-text-1"
                  >
                    {totalAmount ? `${money.format(totalAmount)}만원` : '—'}
                  </output>
                </div>
                {anyTouched && validation.errors.total && (
                  <InlineFieldError>{validation.errors.total}</InlineFieldError>
                )}
                <div className="flex justify-between gap-3 border-t border-border pt-3 text-caption">
                  <span className="text-text-3">분석 기간</span>
                  <strong className="text-right">
                    {form.startDate || '—'}
                    <br />– {form.endDate || '—'}
                  </strong>
                </div>
                <div className="border-t border-border pt-4">
                  <DonutChart
                    segments={composition}
                    // 금액을 넣기 전에는 빈 원 대신 회색 링으로 자리를 지킨다.
                    total={totalAmount || 1}
                    size={128}
                    thickness={24}
                    className="mx-auto"
                  />
                  <p className="mb-2 mt-4 text-caption text-text-3">
                    자산 구성
                  </p>
                  {composition.map(({ label, value: amount, color }) => (
                    <div
                      key={label}
                      className="flex justify-between py-1 text-caption"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2 rounded-sm"
                          style={{ background: String(color) }}
                        />
                        {label}
                      </span>
                      <strong>{ratio(Number(amount)).toFixed(1)}%</strong>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between gap-3 border-t border-border pt-3 text-caption">
                  <span className="text-text-3">운용 조건</span>
                  <strong className="text-right">
                    일시 투자 · 매수 후 보유
                    <br />
                    리밸런싱 {rebalancingLabel(form.rebalancing)}
                  </strong>
                </div>
                {validation.errors.sum && (
                  <p className="text-caption text-error-text">
                    {validation.errors.sum}
                  </p>
                )}
              </div>
              {canSubmit ? (
                <div className="rounded-control border border-success-border bg-success-bg p-3 text-caption font-semibold text-success-text">
                  입력값 확인 완료 · 실행할 수 있어요
                </div>
              ) : showIssues ? (
                <div className="rounded-control border border-error bg-error-bg p-3 text-caption text-error-text">
                  <strong>해결해야 할 항목 · {issueMessages.length}가지</strong>
                  <ul className="mt-2 space-y-1">
                    {issueMessages.map((message) => (
                      <li key={message}>· {message}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-caption text-text-3">
                  날짜·금액·종목을 확인해 주세요. 최신 시작일의 종목 조회가
                  완료되고 배분 합계가 일치하면 실행할 수 있어요.
                </p>
              )}
            </Card>
            <Card className="hidden space-y-3 lg:block">
              <Button
                type="submit"
                className="w-full"
                disabled={!canSubmit}
                loading={submitting}
                loadingLabel="백테스트 실행 중"
              >
                전략 실험실 실행하기
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setSource('manual');
                  setForm(initialForm);
                  setTouched({});
                  setSubmitError(null);
                }}
              >
                설정 초기화
              </Button>
              <Link
                to="/learning"
                className="block text-center text-caption text-text-3"
              >
                학습으로 돌아가기
              </Link>
            </Card>
            <p className="px-1 text-caption leading-relaxed text-text-3">
              과거 결과는 미래 수익을 예측하거나 보장하지 않습니다.
            </p>
          </div>
        </fieldset>
        <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:hidden">
          <div className="mx-auto max-w-md space-y-2">
            {/* 설정 요약은 모바일에서 맨 아래에 있어, 합계는 여기서도 보여 준다. */}
            <div
              aria-live="polite"
              className="flex items-baseline justify-between gap-3 px-1"
            >
              <span className="text-caption text-text-3">초기 투자금</span>
              <strong className="text-subtitle text-text-1">
                {totalAmount ? `${money.format(totalAmount)}만원` : '—'}
              </strong>
            </div>
            <Button
              type="submit"
              className="w-full"
              aria-label="모바일 전략 실험실 실행하기"
              disabled={!canSubmit}
              loading={submitting}
              loadingLabel="백테스트 실행 중"
            >
              전략 실험실 실행하기
            </Button>
          </div>
        </div>
      </form>
      {archiveOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-0 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-picker-title"
            className="h-svh max-h-none w-full max-w-2xl overflow-y-auto bg-card p-5 shadow-lg sm:h-auto sm:max-h-[80svh] sm:rounded-card sm:p-6"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="archive-picker-title" className="text-title text-text-1">
                저장한 전략 목록
              </h2>
              <Button
                type="button"
                variant="text"
                onClick={() => setArchiveOpen(false)}
              >
                닫기
              </Button>
            </div>
            <p className="mt-2 text-caption text-text-3">
              고른 전략의 설정은 모두 다시 수정할 수 있어요.
            </p>
            {archiveItems.length > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                <SortToggle
                  options={archiveSortOptions}
                  value={archiveSort}
                  onChange={setArchiveSort}
                />
              </div>
            )}
            <div className="mt-5 space-y-3">
              {shownArchive.map((item) => (
                <button
                  key={item.portfolioId}
                  type="button"
                  disabled={archiveLoadingId !== null}
                  className="flex w-full items-center gap-4 rounded-control border border-border p-4 text-left hover:border-primary disabled:opacity-60"
                  onClick={() => void applyArchive(item.portfolioId)}
                >
                  {/* 옆의 비중 문구가 같은 정보를 읽어 주므로 도넛은 장식이다. */}
                  <DonutChart
                    segments={item.assetRatios.map((ratio) => ({
                      label: assetGroupNames[ratio.type],
                      value: ratio.ratio * 100,
                      color: assetChartColors[ratio.type],
                    }))}
                    size={72}
                    thickness={14}
                  />
                  <span className="min-w-0 flex-1 break-keep">
                    <strong>{item.title}</strong>
                    <span className="mt-1 block text-caption text-text-3">
                      {item.startDate} – {item.endDate} ·{' '}
                      {money.format(item.totalAmount)}원
                    </span>
                    <span className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-caption">
                      <span className="text-text-3">
                        누적 수익률{' '}
                        <strong className="text-error-text">
                          {percent(item.returnRate)}
                        </strong>
                      </span>
                      <span className="text-text-3">
                        최대 낙폭{' '}
                        <strong className="text-primary-hover">
                          {percent(item.maxDrawdown)}
                        </strong>
                      </span>
                    </span>
                    <span className="mt-2 block text-caption text-text-3">
                      {item.assetRatios
                        .map(
                          (ratio) =>
                            `${assetGroupNames[ratio.type]} ${(ratio.ratio * 100).toFixed(0)}%`,
                        )
                        .join(' · ')}
                    </span>
                    {archiveLoadingId === item.portfolioId && (
                      <span className="mt-2 block text-caption text-primary">
                        전략을 불러오는 중이에요.
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
            <Pager
              pageCount={archivePageCount}
              current={archiveCurrentPage}
              onChange={setArchivePage}
              label="저장한 전략 쪽 이동"
            />
            {archiveError && (
              <p className="mt-4 text-caption text-error-text" role="alert">
                {archiveError}
              </p>
            )}
          </div>
        </div>
      )}
      {pickerType && (
        <AssetPickerDialog
          type={pickerType}
          items={pickerType === 'ETF' ? assets.etf.items : assets.stocks.items}
          selectedCodes={form.rows
            .filter((row) => row.type === pickerType)
            .map((row) => row.code)}
          onClose={() => setPickerType(null)}
          onConfirm={(codes) => confirmAssets(pickerType, codes)}
        />
      )}
      {submitting && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-surface-1/95 p-6">
          <div
            className="max-w-md text-center"
            role="status"
            aria-live="polite"
          >
            <Spinner label="백테스트 실행 중" className="mx-auto size-10" />
            <h2 className="mt-6 text-title text-text-1">
              과거 시장에서 전략을 실행하고 있어요.
            </h2>
            <p className="mt-2 text-text-3">
              계산에는 잠시 시간이 걸릴 수 있어요. 완료되면 결과 화면으로
              이동합니다.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
