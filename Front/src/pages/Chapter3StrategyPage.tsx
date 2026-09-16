import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DonutChart from '@/components/ui/chart/DonutChart';
import ErrorState from '@/components/ui/ErrorState';
import Input from '@/components/ui/Input';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import {
  getChapter3Assets,
  getChapter3Scenario,
  runChapter3Backtest,
} from '@/features/learning/api';
import {
  capAmountInput,
  toChapter3Request,
  validateChapter3Allocation,
  type FixedAmounts,
} from '@/features/learning/chapter3Allocation';
import {
  chapter3ResultPath,
  writeChapter3Result,
} from '@/features/learning/chapter3Result';
import { chapter2Assets } from '@/features/learning/chapter2Draft';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import { useChapterGate } from '@/features/learning/chapterGate';
import { isChapterUnlocked } from '@/features/learning/learningStatus';
import type { Chapter3ScenarioResponse } from '@/features/learning/types';
import AssetPickerDialog from '@/features/rehearsal/AssetPickerDialog';
import { dottedDate } from '@/features/rehearsal/format';
import { assetGroupName } from '@/features/rehearsal/issueLabels';
import domesticCasesImage from '@/assets/learning/chapter3/domestic-cases.png';
import pandemicDeclarationImage from '@/assets/learning/chapter3/pandemic-declaration.png';
import supplyChainImage from '@/assets/learning/chapter3/supply-chain.png';
import {
  REHEARSAL_POLICY,
  normalizeAmountInput,
  parseAmount,
  type AllocationRow,
} from '@/features/rehearsal/rehearsalForm';
import { useAssetQueries } from '@/features/rehearsal/useRehearsalAssets';
import type { AssetType } from '@/features/rehearsal/types';

/** MVP의 Chapter 3 시나리오는 하나뿐이라 화면이 식별자를 소유한다. */
const SCENARIO_ID = 'SCENARIO_01';

const CHECKS = [
  '결정 기준 시각과 당시 사회·경제 상황을 확인했어요',
  '고정 조건(투자금·학습용 평가 기간·매수 후 보유)을 확인했어요',
  '주식 몫의 ETF·단일종목 금액과 종목을 확인했어요',
] as const;

/**
 * 5.4가 이슈별 이미지를 주지 않아 화면이 제목으로 짝지어 들고 있다.
 * 짝이 없으면 이미지 없이 제목과 설명만 그린다.
 */
const issueImages: Record<string, string> = {
  '국제적 감염병 비상사태 선언': pandemicDeclarationImage,
  '생산과 물류 차질': supplyChainImage,
  '국내 감염 사례 증가': domesticCasesImage,
};

/** ETF와 단일종목은 화면에서 모두 주식 몫으로 읽으므로 하나로 합쳐 보여 준다. */
function allowedAssetLabels(types: string[]) {
  const names = types.map((type) =>
    type === 'ETF' || type === 'STOCK' ? '주식' : assetGroupName(type),
  );
  return [...new Set(names)].join('·');
}

const money = new Intl.NumberFormat('ko-KR');
const manwon = (value: number) => `${money.format(value)}만원`;

const [stockAsset, ...fixedAssets] = chapter2Assets;

export default function Chapter3StrategyPage() {
  const gate = useChapterGate((status) => isChapterUnlocked(status, 3));
  const [scenario, setScenario] = useState<Chapter3ScenarioResponse | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  const reload = () => {
    setScenario(null);
    setError(null);
    setRetry((value) => value + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    getChapter3Scenario(SCENARIO_ID, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        // 만원 단위로 입력받는 화면이라 초기 투자금이 만원으로 떨어져야 배분이 성립한다.
        if (response.totalAmount % REHEARSAL_POLICY.wonPerManwon !== 0) {
          setError('시나리오의 초기 투자금을 만원 단위로 표시할 수 없습니다.');
          return;
        }
        setScenario(response);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error
            ? cause.message
            : '시나리오를 불러오지 못했습니다.',
        );
      });
    return () => controller.abort();
  }, [retry]);

  if (gate) return gate;
  if (error)
    return (
      <ErrorState
        title="시나리오를 불러오지 못했어요"
        description={error}
        action={<Button onClick={reload}>다시 시도</Button>}
      />
    );
  if (!scenario)
    return (
      <div className="py-20 text-center" role="status">
        <Spinner label="시나리오 불러오는 중" className="mx-auto" />
      </div>
    );
  return <Chapter3Strategy scenario={scenario} />;
}

function Chapter3Strategy({
  scenario,
}: {
  scenario: Chapter3ScenarioResponse;
}) {
  const navigate = useNavigate();
  const { complete } = useLearningStatus();
  const heading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const [rows, setRows] = useState<AllocationRow[]>([]);
  const [amounts, setAmounts] = useState<FixedAmounts>({
    bond: '0',
    gold: '0',
    cash: '0',
  });
  const [checked, setChecked] = useState([false, false, false]);
  const [pickerType, setPickerType] = useState<AssetType | null>(null);
  // 카드를 한 장씩 보여 주고 마지막에서 처음으로 돌아온다.
  const [issueIndex, setIssueIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const assets = useAssetQueries(SCENARIO_ID, (type, signal) =>
    getChapter3Assets(SCENARIO_ID, type, signal),
  );

  const { startDate, endDate } = scenario.investmentPeriod;
  const totalManwon = scenario.totalAmount / REHEARSAL_POLICY.wonPerManwon;
  const period = `${dottedDate(startDate)} – ${dottedDate(endDate)}`;
  const percent = (value: number) =>
    `${((value / totalManwon) * 100).toFixed(1)}%`;
  const { investmentPolicy } = scenario;
  const issueCount = scenario.economicIssues.length;
  // 서버가 빈 배열을 주면 캐러셀 자체를 그리지 않는다.
  const issue =
    issueCount > 0
      ? scenario.economicIssues[issueIndex % issueCount]
      : undefined;
  const fixedConditions = [
    { label: '기준 투자금', value: manwon(totalManwon) },
    { label: '학습용 평가 기간', value: period },
    { label: '투자 방식', value: investmentPolicy.investmentMethodLabel },
    { label: '운용 방식', value: investmentPolicy.holdingMethodLabel },
    {
      label: '리밸런싱',
      value: investmentPolicy.rebalancing ? '있음' : '없음',
    },
    {
      label: '자산군',
      value: allowedAssetLabels(investmentPolicy.allowedAssetTypes),
    },
  ];

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 시나리오가 도착해 제목이 그려진 뒤에 포커스를 옮긴다.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const validation = validateChapter3Allocation(
    rows,
    amounts,
    scenario.allocationRules,
  );
  const amountOf = (value: string) => parseAmount(value) ?? 0;
  const sumOf = (type: AssetType) =>
    rows
      .filter((row) => row.type === type)
      .reduce((sum, row) => sum + amountOf(row.amountInput), 0);
  const etfSum = sumOf('ETF');
  const singleSum = sumOf('STOCK');
  const groupAmounts = {
    stock: etfSum + singleSum,
    bond: amountOf(amounts.bond),
    gold: amountOf(amounts.gold),
    cash: amountOf(amounts.cash),
  };
  const allocated = Object.values(groupAmounts).reduce(
    (sum, value) => sum + value,
    0,
  );
  const remain = totalManwon - allocated;
  const sumOk = remain === 0;
  const pickOk =
    rows.length > 0 && rows.every((row) => amountOf(row.amountInput) > 0);
  const unavailable = rows.some(
    (row) =>
      !(row.type === 'ETF' ? assets.etf : assets.stocks).items.some(
        (asset) => asset.code === row.code,
      ),
  );
  const canRun =
    validation.valid && pickOk && assets.ready && !unavailable && !submitting;
  // 이 칸이 가질 수 있는 최대. 나머지 자산이 이미 쓴 몫을 뺀 값이다.
  const budgetFor = (previous: string) =>
    totalManwon - (allocated - amountOf(previous));
  const takeAmount = (next: string, previous: string) =>
    capAmountInput(normalizeAmountInput(next, previous), budgetFor(previous));

  const updateRow = (id: string, amountInput: string) =>
    setRows((previous) =>
      previous.map((row) => (row.id === id ? { ...row, amountInput } : row)),
    );

  function confirmAssets(type: AssetType, codes: string[]) {
    const query = type === 'ETF' ? assets.etf : assets.stocks;
    setRows((previous) => [
      ...previous.filter((row) => row.type !== type),
      ...codes.flatMap((code) => {
        const current = previous.find(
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
    ]);
    setPickerType(null);
  }

  async function run() {
    if (!canRun || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const execution = await runChapter3Backtest(
        SCENARIO_ID,
        toChapter3Request(rows, amounts),
      );
      // 저장하지 않는 실행이라 이 탭에 남기지 못하면 결과 화면이 빈손이 된다.
      writeChapter3Result(SCENARIO_ID, execution);
      if (!mounted.current) return;
      // 전략을 확정해 실행한 시점이 Chapter 3 수료다.
      await complete(3);
      if (!mounted.current) return;
      await navigate(chapter3ResultPath(SCENARIO_ID));
    } catch (error) {
      if (!mounted.current) return;
      setSubmitError(
        error instanceof ApiError && error.status === 504
          ? '응답 시간이 초과됐어요. 결과를 저장하지 않는 실행이라 다시 실행해도 안전해요. 잠시 후 다시 시도해 주세요.'
          : error instanceof Error
            ? error.message
            : '실행하지 못했습니다. 다시 시도해 주세요.',
      );
      if (
        error instanceof ApiError &&
        (error.code === 'ASSET_NOT_AVAILABLE_AT_START_DATE' ||
          error.code === 'ASSET_DATA_NOT_AVAILABLE')
      )
        assets.retry();
    } finally {
      lock.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  function assetGroup(type: AssetType) {
    const query = type === 'ETF' ? assets.etf : assets.stocks;
    const label = type === 'ETF' ? 'ETF' : '단일종목';
    const groupRows = rows.filter((row) => row.type === type);
    const sum = type === 'ETF' ? etfSum : singleSum;
    // 5.5는 조건에 맞는 종목이 없으면 빈 배열을 준다. 고를 것이 없음을 알려야 한다.
    const empty = query.status === 'success' && query.items.length === 0;
    return (
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-2 flex w-full items-center justify-between gap-3">
          <span className="font-bold text-text-1">{label}</span>
          <span className="text-caption text-text-3">
            {groupRows.length}개 선택 · {manwon(sum)} · {percent(sum)}
          </span>
        </legend>
        {query.status === 'loading' && (
          <div className="flex items-center gap-2 text-caption text-text-3">
            <Spinner label={`${label} 종목 조회 중`} />
            <p>종목을 불러오는 중이에요.</p>
          </div>
        )}
        {query.status === 'error' && (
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
        )}
        {query.status === 'success' && empty && (
          <p
            role="status"
            className="rounded-control border border-dashed border-border-strong bg-surface-1 p-4 text-caption text-text-3"
          >
            이 학습용 평가 기간에 고를 수 있는 {label}
            {type === 'ETF' ? '가' : '이'} 없어요. 다른 자산으로 배분해 주세요.
          </p>
        )}
        {query.status === 'success' && !empty && groupRows.length === 0 && (
          <p
            role="status"
            className="rounded-control border border-dashed border-border-strong bg-surface-1 p-4 text-caption text-text-3"
          >
            고른 {label}
            {type === 'ETF' ? '가' : '이'} 없어요. 아래에서 추가해 주세요.
          </p>
        )}
        {groupRows.map((row) => {
          const missing =
            query.status === 'success' &&
            !query.items.some((asset) => asset.code === row.code);
          return (
            <div
              key={row.id}
              className="grid items-start gap-3 rounded-control border border-border p-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
            >
              <div className="min-w-0 py-1">
                <div className="flex items-center gap-2">
                  <strong className="truncate text-text-1">{row.name}</strong>
                  <span className="rounded-md bg-tint px-2 py-1 text-caption text-primary-hover">
                    {label}
                  </span>
                </div>
                <p className="mt-1 text-caption text-text-3">{row.code}</p>
                {missing && (
                  <p className="mt-2 text-caption text-error-text">
                    이 평가 기간에 투자할 수 없는 종목이에요. 삭제하고 다시 골라
                    주세요.
                  </p>
                )}
              </div>
              <Input
                label={`${row.name} 투자금`}
                type="text"
                inputMode="numeric"
                suffix="만원"
                value={row.amountInput}
                onChange={(event) =>
                  updateRow(
                    row.id,
                    takeAmount(event.target.value, row.amountInput),
                  )
                }
                errorMessage={validation.errors[`${row.id}-amount`]}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={`${row.name} 삭제`}
                onClick={() =>
                  setRows((previous) =>
                    previous.filter((item) => item.id !== row.id),
                  )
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
          className="w-full border-dashed"
          disabled={query.status !== 'success' || empty}
          onClick={() => setPickerType(type)}
        >
          ＋ {label} 추가
        </Button>
      </fieldset>
    );
  }

  return (
    <section
      className="mx-auto max-w-[75rem] space-y-6 pb-32 lg:pb-0"
      aria-labelledby="chapter3-title"
    >
      <div className="space-y-5">
        <ol
          aria-label="학습 단계"
          className="hidden items-center gap-3 text-caption font-semibold md:flex"
        >
          <li className="text-success-text">✓ Chapter 1</li>
          <li aria-hidden="true" className="h-px w-5 bg-border" />
          <li className="text-success-text">✓ Chapter 2</li>
          <li aria-hidden="true" className="h-px w-5 bg-border" />
          <li aria-current="step" className="text-primary-hover">
            3 Chapter 3
          </li>
        </ol>
        <div className="-mx-[var(--page-gutter)] -mt-6 space-y-3 border-b border-border bg-card px-[var(--page-gutter)] py-4 md:hidden">
          <div className="flex items-center justify-between gap-3 text-caption">
            <p>
              <strong className="text-primary-hover">CHAPTER 3</strong>
              <span className="ml-2 text-text-3">전략 확정</span>
            </p>
            <strong className="text-primary-hover">8–11 / 11</strong>
          </div>
          <Progress
            value={11}
            max={11}
            label="Chapter 3 학습 화면 8–11 / 11"
            showLabel={false}
            showValue={false}
          />
        </div>
        <div className="min-w-0">
          <h1
            id="chapter3-title"
            ref={heading}
            tabIndex={-1}
            className="text-display text-text-1 outline-none"
          >
            당시 정보 안에서 네 자산 금액을 정해요
          </h1>
          <p className="mt-2 text-body text-text-3">
            학습 화면 8 – 11 / 11 · 결정 기준 시각 이후의 가격과 발표 자료는
            전략을 확정할 때까지 보이지 않아요.
          </p>
        </div>
      </div>

      <Card className="space-y-5 p-5 sm:p-8">
        <div className="rounded-control border-[1.5px] border-primary p-5 md:flex md:items-center md:justify-between md:gap-6">
          <div className="min-w-0">
            <p className="text-caption font-bold text-primary-hover">
              결정 기준 시각 · 잠금
            </p>
            <p className="mt-1 text-title text-text-1">
              {scenario.decisionPointLabel}
            </p>
          </div>
          <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-caption md:mt-0 md:w-80 md:shrink-0 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <div className="flex justify-between gap-4">
              <dt className="text-text-4">판단 기준일</dt>
              <dd className="font-semibold text-text-2">
                {dottedDate(scenario.decisionDate)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-4">학습용 평가 기간</dt>
              <dd className="font-semibold text-text-2">{period}</dd>
            </div>
          </dl>
        </div>
        <div className="space-y-3">
          <p className="text-body text-text-2">{scenario.introduction}</p>
          <ul className="flex flex-wrap gap-2">
            {scenario.concepts.map((concept) => (
              <li
                key={concept}
                className="rounded-md bg-tint px-2 py-1 text-caption font-semibold text-primary-hover"
              >
                {concept}
              </li>
            ))}
          </ul>
        </div>
        {issue && (
          <div
            aria-roledescription="carousel"
            aria-label="당시 사회·경제 상황"
            className="flex flex-wrap items-center justify-center gap-2 sm:gap-3"
          >
            <Button
              variant="secondary"
              size="sm"
              aria-label="이전 상황 보기"
              className="order-2 size-11 rounded-full px-0 text-body sm:order-1"
              onClick={() =>
                setIssueIndex(
                  (current) => (current - 1 + issueCount) % issueCount,
                )
              }
            >
              <span aria-hidden="true">‹</span>
            </Button>
            <article
              aria-label={`${issueCount}개 중 ${issueIndex + 1}번째`}
              className="order-1 w-full min-w-0 rounded-control border border-tint-border bg-tint-weak p-4 sm:order-2 sm:w-auto sm:flex-1 sm:p-5"
            >
              <div className="grid gap-4 sm:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] sm:items-start sm:gap-6">
                {issueImages[issue.title] && (
                  <img
                    // 제목과 설명이 같은 내용을 전하므로 삽화는 장식으로 둔다.
                    alt=""
                    src={issueImages[issue.title]}
                    className="aspect-square w-full rounded-control object-cover"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-subtitle text-text-1">{issue.title}</h3>
                  <p className="mt-2 text-body text-text-2">
                    {issue.description}
                  </p>
                </div>
              </div>
            </article>
            <Button
              variant="secondary"
              size="sm"
              aria-label="다음 상황 보기"
              className="order-4 size-11 rounded-full px-0 text-body sm:order-3"
              onClick={() =>
                setIssueIndex((current) => (current + 1) % issueCount)
              }
            >
              <span aria-hidden="true">›</span>
            </Button>
            {/* 위치는 카드의 "n개 중 m번째"가 읽어 주므로 점은 장식으로 둔다. */}
            <ol
              aria-hidden="true"
              className="order-3 flex justify-center gap-2 sm:order-4 sm:w-full"
            >
              {scenario.economicIssues.map((item, index) => (
                <li
                  key={item.title}
                  className={`size-2 rounded-full ${index === issueIndex ? 'bg-primary' : 'bg-border-strong'}`}
                />
              ))}
            </ol>
          </div>
        )}
        <section
          aria-labelledby="market-conditions"
          className="rounded-control border border-border p-4"
        >
          <h3 id="market-conditions" className="font-bold text-text-1">
            당시 확인된 시장 조건
          </h3>
          <ul className="mt-3 grid gap-2 text-caption text-text-2 sm:grid-cols-2">
            {scenario.marketConditions.map((condition) => (
              <li key={condition} className="flex gap-2">
                <span aria-hidden="true" className="text-text-4">
                  ·
                </span>
                {condition}
              </li>
            ))}
          </ul>
        </section>
        <div className="rounded-control border border-dashed border-border-strong bg-surface-1 p-4">
          <p className="font-bold text-text-1">사용할 수 없는 자료</p>
          <p className="mt-1 text-caption text-text-3">
            {scenario.decisionPointLabel} 뒤에 공개된 자료는 공식 기관의
            자료여도 당시 판단 근거가 될 수 없습니다. 기준 시각 이후의 가격,
            최종 수익률, 최대 낙폭도 전략 확정 전까지 보이지 않습니다.
          </p>
        </div>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="min-w-0 space-y-6">
          <Card className="space-y-6 p-5 sm:p-8">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-caption">
                <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                  자산 배분
                </span>
                <span className="text-text-4">
                  초기 투자금 {manwon(totalManwon)} 고정 · 만원 단위 입력
                </span>
              </div>
              <h2 className="text-subtitle text-text-1">자산별 투자 금액</h2>
              <p className="text-caption text-text-3">
                금액으로 입력하고 비율은 표시만 해요. 네 자산 금액의 합계가 초기
                투자금과 정확히 같아야 확정할 수 있어요. 보유하지 않을 자산은
                0만원으로 둬요.
              </p>
            </div>

            <section
              aria-labelledby="stock-allocation"
              className="space-y-4 rounded-control border border-border p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="stock-allocation"
                  className="flex items-center gap-2 font-bold text-text-1"
                >
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-sm"
                    style={{ backgroundColor: stockAsset.color }}
                  />
                  {stockAsset.label}
                </h3>
                <p className="text-caption text-text-3">
                  합계 {manwon(groupAmounts.stock)} ·{' '}
                  {percent(groupAmounts.stock)}
                </p>
              </div>
              <p className="text-caption text-text-3">
                ETF와 단일종목을 각각 여러 개 고를 수 있어요. 고른 종목마다
                금액을 나눠 입력해요.
              </p>
              <div className="space-y-5">
                {assetGroup('ETF')}
                {assetGroup('STOCK')}
              </div>
              <p className="text-caption text-text-4">
                평가 기간 전체를 계산할 수 없는 종목과 기준 시각 이후의
                가격·수익률·차트는 목록에 없어요. 목록은 선택지이며 추천이
                아니고 기본 선택값도 없어요.
              </p>
            </section>

            <div className="space-y-4">
              {fixedAssets.map((asset) => (
                <div
                  key={asset.key}
                  className="grid items-start gap-3 rounded-control border border-border p-4 sm:grid-cols-[minmax(0,1fr)_10rem]"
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
                    <p className="mt-1 text-caption text-text-3">
                      {asset.description}
                    </p>
                  </div>
                  <Input
                    label={`${asset.label} 투자금`}
                    type="text"
                    inputMode="numeric"
                    suffix="만원"
                    value={amounts[asset.key]}
                    onChange={(event) =>
                      setAmounts((previous) => ({
                        ...previous,
                        [asset.key]: takeAmount(
                          event.target.value,
                          previous[asset.key],
                        ),
                      }))
                    }
                    errorMessage={validation.errors[`${asset.key}Amount`]}
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-6 p-5 sm:p-8">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-caption">
                <span className="rounded-md bg-surface-2 px-2 py-1 font-bold text-text-2">
                  최종 확인
                </span>
              </div>
              <h2 className="text-subtitle text-text-1">
                확정 전에 마지막으로 확인해요
              </h2>
              <p className="text-caption text-text-3">
                확정 전 최종 점검 · 5항목 · 위 2개는 확정을 막는 조건이에요.
                나머지는 확인만 해요.
              </p>
            </div>

            <ul className="space-y-2">
              <li
                className={`flex items-start gap-3 rounded-control border p-4 ${sumOk ? 'border-success bg-success-bg' : 'border-error bg-error-bg'}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md text-caption font-bold text-white ${sumOk ? 'bg-success' : 'bg-error'}`}
                >
                  {sumOk ? '✓' : '!'}
                </span>
                <p className="min-w-0 flex-1 text-caption text-text-1">
                  {sumOk
                    ? '네 자산 금액의 합계가 초기 투자금과 일치해요'
                    : remain > 0
                      ? `남은 금액 ${manwon(remain)}이 배분되지 않았어요`
                      : `초기 투자금보다 ${manwon(-remain)} 많아요`}
                </p>
                <span className="shrink-0 rounded-md bg-card px-2 py-1 text-caption font-semibold text-text-3">
                  확정 차단
                </span>
              </li>
              <li
                className={`flex items-start gap-3 rounded-control border p-4 ${pickOk ? 'border-success bg-success-bg' : 'border-error bg-error-bg'}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md text-caption font-bold text-white ${pickOk ? 'bg-success' : 'bg-error'}`}
                >
                  {pickOk ? '✓' : '!'}
                </span>
                <p className="min-w-0 flex-1 text-caption text-text-1">
                  {rows.length === 0
                    ? '주식 몫에 담을 ETF나 단일종목을 한 개 이상 추가해 주세요'
                    : pickOk
                      ? '고른 종목마다 금액을 입력했어요'
                      : '금액이 0만원인 종목이 있어요. 금액을 넣거나 종목을 삭제해 주세요'}
                </p>
                <span className="shrink-0 rounded-md bg-card px-2 py-1 text-caption font-semibold text-text-3">
                  확정 차단
                </span>
              </li>
              {CHECKS.map((label, index) => (
                <li key={label}>
                  <label
                    className={`flex min-h-touch cursor-pointer items-center gap-3 rounded-control border p-4 ${checked[index] ? 'border-primary bg-tint' : 'border-border'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked[index]}
                      onChange={() =>
                        setChecked((previous) =>
                          previous.map((value, i) =>
                            i === index ? !value : value,
                          ),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 text-caption text-text-1">
                      {label}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="h-fit lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <Card className="space-y-6 p-5 sm:p-8">
            <h2 className="text-subtitle text-text-1">배분 현황과 고정 조건</h2>
            <div className="grid gap-6">
              <section
                aria-labelledby="allocation-summary"
                className="space-y-4"
              >
                <h3
                  id="allocation-summary"
                  className="text-caption font-bold text-text-3"
                >
                  배분 현황
                </h3>
                <DonutChart
                  segments={chapter2Assets.map((asset) => ({
                    label: asset.label,
                    value: groupAmounts[asset.key],
                    color: asset.color,
                  }))}
                  total={totalManwon}
                  size={144}
                  thickness={24}
                  label={`자산 배분 합계 ${percent(allocated)}`}
                  className="mx-auto"
                >
                  <span className="text-caption text-text-3">합계</span>
                  <output
                    aria-live="polite"
                    className={`text-title ${sumOk ? 'text-text-1' : 'text-error-text'}`}
                  >
                    {percent(allocated)}
                  </output>
                </DonutChart>
                <dl className="space-y-2 text-caption">
                  {chapter2Assets.map((asset) => (
                    <div
                      key={asset.key}
                      className="flex items-center justify-between gap-3"
                    >
                      <dt className="flex items-center gap-2 text-text-1">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-sm"
                          style={{ backgroundColor: asset.color }}
                        />
                        {asset.label} {percent(groupAmounts[asset.key])}
                      </dt>
                      <dd className="font-semibold text-text-2">
                        {manwon(groupAmounts[asset.key])}
                      </dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-border pt-3 font-bold text-text-1">
                    <dt>합계</dt>
                    <dd className={sumOk ? '' : 'text-error-text'}>
                      {manwon(allocated)}
                    </dd>
                  </div>
                  <div className="flex justify-between font-bold">
                    <dt className="text-text-1">남은 금액</dt>
                    <dd
                      className={
                        sumOk ? 'text-primary-hover' : 'text-error-text'
                      }
                    >
                      {remain >= 0 ? manwon(remain) : `${manwon(-remain)} 초과`}
                    </dd>
                  </div>
                </dl>
              </section>

              <section aria-labelledby="fixed-conditions" className="space-y-3">
                <h3
                  id="fixed-conditions"
                  className="text-caption font-bold text-text-3"
                >
                  고정 운용 조건
                </h3>
                <dl className="overflow-hidden rounded-control border border-border text-caption">
                  {fixedConditions.map((condition) => (
                    <div
                      key={condition.label}
                      className="flex justify-between gap-3 border-b border-border p-3 last:border-b-0"
                    >
                      <dt className="text-text-4">{condition.label}</dt>
                      <dd className="text-right font-semibold text-text-1">
                        {condition.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
          </Card>
        </div>
      </div>

      {submitError && (
        <ErrorState
          title="전략을 실행하지 못했어요"
          description={`${submitError} 지금 입력한 금액과 종목은 그대로 남아 있어요.`}
          action={
            <Button type="button" onClick={() => void run()}>
              다시 실행하기
            </Button>
          }
        />
      )}

      <p className="text-caption text-text-3">
        실행하면 고정 조건으로 계산해 결과를 보여줘요. 이때 처음으로 기준 시각
        이후의 가격이 열려요. 과거 결과는 미래 성과를 예측하거나 보장하지
        않습니다.
      </p>

      <nav
        aria-label="Chapter 3 학습 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:rounded-card lg:border"
      >
        <div className="mx-auto flex max-w-[75rem] gap-3 lg:justify-end">
          <Link
            to="/learning/chapters/2/compare"
            className={buttonClassName({
              variant: 'secondary',
              className: 'px-4',
            })}
          >
            전략 수정하기
          </Link>
          <Button
            className="min-w-0 flex-1 lg:flex-none"
            disabled={!canRun}
            loading={submitting}
            loadingLabel="실행 중"
            onClick={() => void run()}
          >
            이 전략으로 실행하기
          </Button>
        </div>
        {!canRun && !submitting && (
          <p
            aria-live="polite"
            className="mt-2 text-center text-caption text-error-text lg:text-right"
          >
            금액 합계가 초기 투자금과 다르거나, 종목을 고르지 않으면 실행할 수
            없어요.
          </p>
        )}
      </nav>

      {pickerType && (
        <AssetPickerDialog
          type={pickerType}
          items={(pickerType === 'ETF' ? assets.etf : assets.stocks).items}
          selectedCodes={rows
            .filter((row) => row.type === pickerType)
            .map((row) => row.code)}
          title={`평가 기간 내내 투자할 수 있는 ${pickerType === 'ETF' ? 'ETF' : '단일종목'}만 골라요`}
          description={`시작일에 투자할 수 없거나 ${period} 전체 가격이 없는 종목은 목록에 없어요. 기준 시각 이후의 가격·수익률·차트도 전략을 확정할 때까지 보이지 않아요.`}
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
              당시 정보로 정한 전략을 과거 시장에서 실행하고 있어요.
            </h2>
            <p className="mt-2 text-text-3">
              계산이 끝나면 기준 시각 이후의 가격이 처음으로 열리고 결과
              화면으로 이동합니다.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
