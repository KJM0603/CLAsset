import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DatePicker from '@/components/ui/DatePicker';
import Input from '@/components/ui/Input';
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
import { getLearningProgress } from '@/features/learning/api';
import {
  getArchiveList,
  loadArchivePortfolio,
  runBacktest,
} from '@/features/rehearsal/api';
import {
  formFromArchive,
  initialForm,
  isValidDate,
  normalizeAmountInput,
  parseAmount,
  REHEARSAL_POLICY,
  toBacktestRequest,
  validateForm,
  type AllocationRow,
} from '@/features/rehearsal/rehearsalForm';
import {
  addCalendarYears,
  QUICK_PERIOD_YEARS,
} from '@/features/rehearsal/rehearsalDate';
import { percent } from '@/features/rehearsal/format';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import { useRehearsalAssets } from '@/features/rehearsal/useRehearsalAssets';
import type {
  ArchivePortfolioSummary,
  AssetType,
} from '@/features/rehearsal/types';

const money = new Intl.NumberFormat('ko-KR');
const STAGE_CHARACTERS = [
  { name: '알', manual: stage1Manual, vault: stage1Vault },
  { name: '작은 개미', manual: stage2Manual, vault: stage2Vault },
  { name: '일개미', manual: stage3Manual, vault: stage3Vault },
  { name: '여왕개미', manual: stage4Manual, vault: stage4Vault },
] as const;
// ponytail: 별도 성장 단계 API가 생기면 chapterId 임시 매핑을 그 값으로 교체한다.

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
export default function RehearsalPage() {
  const [form, setForm] = useState(initialForm);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [source, setSource] = useState<'manual' | 'archive'>('manual');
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
  const [pickerType, setPickerType] = useState<AssetType | null>(null);
  const [stageNumber, setStageNumber] = useState(1);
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
    getLearningProgress(controller.signal)
      .then(({ chapterId }) => {
        if (!controller.signal.aborted)
          setStageNumber(
            Number.isInteger(chapterId) && chapterId >= 1 && chapterId <= 4
              ? chapterId
              : 1,
          );
      })
      .catch(() => {});
    return () => controller.abort();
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
  const assets = useRehearsalAssets(form.startDate);
  const validation = validateForm(form);
  const amountOf = (value: string) => parseAmount(value) ?? 0;
  const etfAmount = form.rows
    .filter((row) => row.type === 'ETF')
    .reduce((sum, row) => sum + amountOf(row.amountInput), 0);
  const stockAmount = form.rows
    .filter((row) => row.type === 'STOCK')
    .reduce((sum, row) => sum + amountOf(row.amountInput), 0);
  const allocationAmounts = [
    etfAmount,
    stockAmount,
    amountOf(form.bondAmount),
    amountOf(form.goldAmount),
    amountOf(form.cashAmount),
  ];
  const totalAmount = validation.total ?? 0;
  const ratio = (amount: number) =>
    totalAmount > 0 ? (amount / totalAmount) * 100 : 0;
  let donutProgress = 0;
  const donutColors = ['#1b64da', '#7fa9f0', '#46b6de', '#f2c66d', '#12a15d'];
  const donut = `conic-gradient(${allocationAmounts
    .map((amount, index) => {
      const start = donutProgress;
      donutProgress += ratio(amount);
      return `${donutColors[index]} ${start}% ${Math.min(donutProgress, 100)}%`;
    })
    .join(', ')}, #eef1f4 ${Math.min(donutProgress, 100)}% 100%)`;
  const unavailable = form.rows.some(
    (row) =>
      !(row.type === 'ETF' ? assets.etf : assets.stocks).items.some(
        (asset) => asset.code === row.code,
      ),
  );
  const issueMessages = Array.from(
    new Set([
      ...Object.values(validation.errors),
      ...(unavailable
        ? ['시작일에 투자할 수 없는 종목을 다시 선택해 주세요.']
        : []),
    ]),
  );
  const showIssues =
    unavailable ||
    (Object.keys(touched).length > 0 && issueMessages.length > 0);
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
  const field = (
    key: 'totalAmount' | 'bondAmount' | 'goldAmount' | 'cashAmount',
    label: string,
  ) => (
    <Input
      label={label}
      type="text"
      inputMode="numeric"
      suffix="만원"
      required
      value={form[key]}
      errorMessage={touched[key] ? validation.errors[key] : undefined}
      onBlur={() => setTouched((previous) => ({ ...previous, [key]: true }))}
      onChange={(event) =>
        setForm((previous) => ({
          ...previous,
          [key]: normalizeAmountInput(event.target.value, previous[key]),
        }))
      }
    />
  );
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
        {!isValidDate(form.startDate) ? (
          <p>시작일을 선택하면 종목을 조회해요.</p>
        ) : query.status === 'loading' ? (
          <div className="flex items-center gap-2">
            <Spinner label={`${label} 종목 조회 중`} />
            <p>종목을 불러오는 중이에요.</p>
          </div>
        ) : query.status === 'error' ? (
          <ErrorState
            headingLevel={3}
            title={`${label} 조회 실패`}
            description={query.error}
            action={
              <Button type="button" variant="secondary" onClick={assets.retry}>
                다시 조회
              </Button>
            }
          />
        ) : query.items.length === 0 ? (
          <p role="status">
            선택한 시작일에 투자 가능한 {label} 종목이 없습니다. 다른 자산에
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
              ? '변경된 시작일에는 사용할 수 없습니다. 종목을 다시 선택하거나 행을 삭제해 주세요.'
              : touched[`${row.id}-code`]
                ? validation.errors[`${row.id}-code`]
                : undefined;
            return (
              <div
                key={row.id}
                className="space-y-3 rounded-control border border-border p-4"
              >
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
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`${row.name || label} 배분 삭제`}
                  size="sm"
                  onClick={() =>
                    setForm((previous) => ({
                      ...previous,
                      rows: previous.rows.filter((item) => item.id !== row.id),
                    }))
                  }
                >
                  삭제
                </Button>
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
          과거 시장에서 내 전략을 리허설해보세요.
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
              title="리허설 결과를 계산하지 못했어요"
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
              className={`flex min-h-52 flex-col items-center justify-center rounded-control border p-4 text-center disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-72 sm:p-5 ${source === 'archive' ? 'border-primary bg-tint' : 'border-border bg-card'}`}
              onClick={() => setArchiveOpen(true)}
            >
              <img
                src={stageCharacter.vault}
                alt={`${stageCharacter.name} 캐릭터가 보관함에서 저장한 전략을 꺼내는 그림`}
                className="mb-3 h-24 w-auto object-contain sm:mb-4 sm:h-32"
              />
              <strong className="block text-subtitle">보관함 전략</strong>
              <span className="mt-2 block text-caption text-text-3">
                {archiveStatus === 'loading'
                  ? '저장한 전략을 확인하는 중이에요.'
                  : archiveItems.length > 0
                    ? `저장한 전략 ${archiveItems.length}개`
                    : '저장한 전략이 없어요.'}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={source === 'manual'}
              className={`flex min-h-52 flex-col items-center justify-center rounded-control border p-4 text-center sm:min-h-72 sm:p-5 ${source === 'manual' ? 'border-primary bg-tint' : 'border-border bg-card'}`}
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
                className="mb-3 h-24 w-auto object-contain sm:mb-4 sm:h-32"
              />
              <strong className="block text-subtitle">직접 입력하기</strong>
              <span className="mt-2 block text-caption text-text-3">
                처음부터 직접 입력해요. 학습 이력이 없어도 괜찮아요.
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
          <legend className="sr-only">리허설 입력</legend>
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
              </div>
              <div className="rounded-control bg-surface-1 p-4 text-caption leading-relaxed text-text-2">
                종목은 시작일 기준으로 조회하며, 종료일까지 계산 가능한지는
                실행할 때 다시 확인해요.
                <br />
                최소 분석 기간 1년 · 지원 기간{' '}
                {REHEARSAL_POLICY.supportStart.replaceAll('-', '.')} –{' '}
                {REHEARSAL_POLICY.supportEnd.replaceAll('-', '.')}
              </div>
            </Card>
            <Card className="space-y-4 p-5 sm:p-6">
              <StepTitle number={2}>초기 투자금</StepTitle>
              <div className="max-w-sm">
                {field('totalAmount', '투자 금액')}
              </div>
              <p className="text-caption leading-relaxed text-text-3">
                만원 단위로 입력해요. 최소 10만원, 최대 100,000만원(10억원)까지
                입력할 수 있어요.
              </p>
            </Card>
            <Card className="space-y-6 p-5 sm:p-6">
              <StepTitle number={3}>자산별 투자 금액</StepTitle>
              <p className="text-caption text-text-3">
                입력한 금액의 합계가 초기 투자금과 같아야 실행할 수 있어요.
              </p>
              <div className="grid grid-cols-2 gap-3 rounded-control bg-surface-1 p-4 sm:grid-cols-4">
                {[
                  ['초기 투자금', totalAmount],
                  ['현재 배분 금액', validation.sum],
                  [
                    '남은 금액',
                    Number.isSafeInteger(validation.sum)
                      ? totalAmount - validation.sum
                      : 0,
                  ],
                  [
                    '현재 합계',
                    totalAmount > 0 && Number.isSafeInteger(validation.sum)
                      ? `${ratio(validation.sum).toFixed(1)}%`
                      : '—',
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-caption text-text-3">{label}</p>
                    <strong className="mt-1 block">
                      {typeof value === 'number'
                        ? `${money.format(value)}만원`
                        : value}
                    </strong>
                  </div>
                ))}
              </div>
              {assetFields('ETF')}
              {assetFields('STOCK')}
              <fieldset className="space-y-4">
                <legend className="mb-3 text-subtitle text-text-1">
                  채권·금·현금
                </legend>
                {field('bondAmount', '채권 투자금')}
                {field('goldAmount', '금 투자금')}
                {field('cashAmount', '현금 투자금')}
              </fieldset>
            </Card>
            <Card className="space-y-5 p-5 sm:p-6">
              <StepTitle number={4}>고정 운용 조건</StepTitle>
              <p className="text-caption text-text-3">
                이 조건은 변경할 수 없어요.
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  ['투자 방식', '시작일 일시 투자'],
                  ['운용 방식', '매수 후 보유'],
                  ['리밸런싱', '없음'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-control bg-surface-1 p-4">
                    <p className="text-caption text-text-3">{label}</p>
                    <p className="mt-1 font-semibold text-text-1">{value}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <div className="h-fit space-y-4 lg:sticky lg:top-6">
            <Card className="space-y-4 p-5 sm:p-6" variant="accent">
              <h2 className="text-subtitle text-text-1">설정 요약</h2>
              <div aria-live="polite" className="space-y-2">
                <div className="flex justify-between gap-3 text-caption">
                  <span className="text-text-3">초기 투자금</span>
                  <strong>
                    {totalAmount ? `${money.format(totalAmount)}만원` : '—'}
                  </strong>
                </div>
                <div className="flex justify-between gap-3 border-t border-border pt-3 text-caption">
                  <span className="text-text-3">분석 기간</span>
                  <strong className="text-right">
                    {form.startDate || '—'}
                    <br />– {form.endDate || '—'}
                  </strong>
                </div>
                <div className="border-t border-border pt-4">
                  <div
                    className="mx-auto size-32 rounded-full"
                    style={{ background: donut }}
                  >
                    <div className="relative left-1/2 top-1/2 size-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-card" />
                  </div>
                  <p className="mb-2 mt-4 text-caption text-text-3">
                    자산 구성
                  </p>
                  {[
                    ['주식 ETF', etfAmount, donutColors[0]],
                    ['주식 단일종목', stockAmount, donutColors[1]],
                    ['채권', amountOf(form.bondAmount), donutColors[2]],
                    ['금', amountOf(form.goldAmount), donutColors[3]],
                    ['현금', amountOf(form.cashAmount), donutColors[4]],
                  ].map(([label, amount, color]) => (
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
                    리밸런싱 없음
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
                리허설 실행하기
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
          <div className="mx-auto max-w-md">
            <Button
              type="submit"
              className="w-full"
              aria-label="모바일 리허설 실행하기"
              disabled={!canSubmit}
              loading={submitting}
              loadingLabel="백테스트 실행 중"
            >
              리허설 실행하기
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
            <div className="mt-5 space-y-3">
              {archiveItems.map((item) => (
                <button
                  key={item.portfolioId}
                  type="button"
                  disabled={archiveLoadingId !== null}
                  className="w-full rounded-control border border-border p-4 text-left hover:border-primary disabled:opacity-60"
                  onClick={() => void applyArchive(item.portfolioId)}
                >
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
                </button>
              ))}
            </div>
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
