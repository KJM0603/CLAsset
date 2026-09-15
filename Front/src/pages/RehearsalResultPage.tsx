import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import { readCompletedChapters } from '@/features/learning/completion';
import { SCENARIO } from '@/pages/Chapter3StrategyPage';
import queenAnt from '@/assets/landing/char-queen-v4.png';
import queenAntPop from '@/assets/learning/char-queen-pop.png';
import AllocationList from '@/features/rehearsal/AllocationList';
import ComparisonSection from '@/features/rehearsal/ComparisonSection';
import FactSourceLinks from '@/features/rehearsal/FactSourceLinks';
import { allocationRatios, assetGroups } from '@/features/rehearsal/allocation';
import { comparisonName } from '@/features/rehearsal/comparisonLabels';
import {
  dottedDate,
  manwon,
  percent,
  percentPoint,
  valueTone,
} from '@/features/rehearsal/format';
import ResultValueChart from '@/features/rehearsal/ResultValueChart';
import SaveStrategyDialog from '@/features/rehearsal/SaveStrategyDialog';
import {
  getResultComparison,
  getResultGraph,
  getResultIssues,
  loadRehearsalResult,
  saveRehearsalResult,
} from '@/features/rehearsal/api';
import {
  assetGroupName,
  assetGroupNames,
  eventPeriod,
  eventTypeName,
} from '@/features/rehearsal/issueLabels';
import type {
  ExecutionResultResponse,
  IntervalType,
  MatchedEconomicIssue,
  ResultComparison,
  ResultGraphResponse,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';

const intervalNames: Record<IntervalType, string> = {
  MDD: '최대 낙폭',
  DOWN20: '20거래일 최대 하락',
  UP20: '20거래일 최대 상승',
};

function validGraph(
  graph: ResultGraphResponse,
  execution: ExecutionResultResponse,
) {
  return (
    graph.portfolioId === execution.portfolioId &&
    graph.resultId === execution.resultId &&
    graph.currency === 'KRW' &&
    graph.actualStartDate === execution.result.actualStartDate &&
    graph.actualEndDate === execution.result.actualEndDate &&
    graph.points.length > 0 &&
    graph.points[0]?.date === graph.actualStartDate &&
    graph.points.at(-1)?.date === graph.actualEndDate &&
    graph.points.at(-1)?.value === execution.result.finalValue &&
    graph.points.every(
      (point, index) =>
        Number.isFinite(point.value) &&
        (index === 0 || graph.points[index - 1]!.date < point.date),
    )
  );
}

function IntervalAssets({
  assets,
}: {
  assets: ExecutionResultResponse['intervals'][number]['assets'];
}) {
  // 막대는 구간 안에서 기여 크기를 견주기만 한다. 절대 크기를 나타내지 않는다.
  const largest = Math.max(...assets.map((a) => Math.abs(a.contribution)), 0);
  return (
    <div className="mt-4 border-t border-border pt-3">
      <p className="text-caption font-semibold text-text-2">
        자산별 구간 수익률과 성과 기여
      </p>
      <p className="mt-1 text-caption text-text-4">
        기여는 자산의 구간 수익률에 당시 비중을 곱한 값이에요.
      </p>
      <ul className="mt-3 space-y-3">
        {assets.map((asset) => {
          const color =
            assetGroups.find((group) => group.type === asset.type)?.color ??
            'var(--color-text-4)';
          return (
            <li key={asset.type}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-caption">
                <span className="flex items-center gap-2 text-text-2">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-xs"
                    style={{ background: color }}
                  />
                  {assetGroupNames[asset.type]}
                  <span className="text-text-3">
                    비중 {(asset.ratio * 100).toFixed(0)}%
                  </span>
                </span>
                <span className="font-semibold text-text-1">
                  {asset.returnRate === null
                    ? '수익률 —'
                    : percent(asset.returnRate)}{' '}
                  <span className="font-semibold text-text-3">
                    · 기여 {percentPoint(asset.contribution)}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${largest > 0 ? (Math.abs(asset.contribution) / largest) * 100 : 0}%`,
                    background: color,
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface OverlayState {
  portfolioId: number;
  label: string;
  graph: ResultGraphResponse | null;
  error: string | null;
}

interface SaveState {
  portfolioId: number;
  open: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
}

const emptySave = {
  open: false,
  saving: false,
  error: null,
  notice: null,
} satisfies Omit<SaveState, 'portfolioId'>;

interface IssueCardProps {
  issue: MatchedEconomicIssue;
  detailTo: { pathname: string; search: string };
  detailState: unknown;
}

function IssueCard({ issue, detailTo, detailState }: IssueCardProps) {
  return (
    <article className="rounded-panel border border-border bg-surface-1 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="progress">{issue.rank}순위</Badge>
        <Badge variant="locked">{eventTypeName(issue.eventType)}</Badge>
        <span className="text-caption text-text-3">
          {eventPeriod(issue)} · {issue.overlapDays}일 겹침
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-subtitle text-text-1">{issue.title}</h3>
        <Link
          to={detailTo}
          state={detailState}
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          aria-label={`${issue.title} 상세 보기`}
        >
          상세 보기
        </Link>
      </div>
      {issue.confirmedFacts.length > 0 && (
        <ul className="mt-2 space-y-1 text-body text-text-2">
          {issue.confirmedFacts.map((fact, index) => (
            <li key={`${index}-${fact}`}>
              · {fact}
              <FactSourceLinks
                factIndex={index}
                factSourceLinks={issue.factSourceLinks}
              />
            </li>
          ))}
        </ul>
      )}
      {issue.possibleImpactPaths.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-caption font-semibold text-text-2">
            당시 영향 가능 경로
          </p>
          <ul className="mt-2 space-y-1 text-caption text-text-3">
            {issue.possibleImpactPaths.map((path, index) => (
              <li key={`${path.type}-${index}`}>
                <strong className="text-text-2">
                  {assetGroupName(path.type)}
                </strong>{' '}
                · {path.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {issue.uncertainties.length > 0 && (
        <p className="mt-3 text-caption text-text-4">
          불확실성 · {issue.uncertainties.join(' ')}
        </p>
      )}
    </article>
  );
}

interface IssuesSectionProps {
  response: ResultIssuesResponse;
  detailState: unknown;
}

function IssuesSection({ response, detailState }: IssuesSectionProps) {
  const detailSearch = response.issueDataVersion
    ? `?${new URLSearchParams({ issueDataVersion: response.issueDataVersion })}`
    : '';
  if (response.dataStatus === 'NOT_AVAILABLE') {
    return (
      <Card className="mt-6">
        <h2 className="text-title text-text-1">
          주요 변동 구간과 겹치는 경제 이슈
        </h2>
        <p className="mt-3 text-body text-text-2">
          경제 이슈 데이터를 준비하고 있어요.
        </p>
        <p className="mt-2 text-caption text-text-4">
          {response.coverage.note}
        </p>
      </Card>
    );
  }

  return (
    <Card className="mt-6">
      <h2 className="text-title text-text-1">
        주요 변동 구간과 겹치는 경제 이슈
      </h2>
      <p className="mt-2 text-body text-text-3">
        날짜가 겹치는 이슈를 보여드리며, 수익률 변화의 원인을 단정하지 않아요.
      </p>
      <div className="mt-5 space-y-6">
        {response.intervals.length === 0 && (
          <p className="text-body text-text-3">
            설명할 주요 변동 구간이 없어요.
          </p>
        )}
        {response.intervals.map((interval) => (
          <section
            key={interval.intervalId}
            className="border-t border-border pt-5 first:border-0 first:pt-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-subtitle text-text-1">
                {interval.types.map((type) => intervalNames[type]).join(' · ')}
              </h3>
              <span className="text-caption text-text-3">
                {interval.startDate} ~ {interval.endDate}
              </span>
            </div>
            {interval.coverageStatus === 'OUT_OF_RANGE' ? (
              <p className="mt-3 rounded-control bg-surface-2 p-3 text-body text-text-3">
                경제 이슈 제공 날짜 범위 밖의 구간이에요.
              </p>
            ) : (
              <>
                {interval.coverageStatus === 'PARTIAL' && (
                  <p className="mt-3 rounded-control bg-warning-bg p-3 text-caption text-warning-text">
                    이 구간은 일부 날짜의 경제 이슈만 제공됩니다.
                  </p>
                )}
                <div className="mt-3 space-y-3">
                  {interval.issues.length > 0 ? (
                    interval.issues.map((issue) => (
                      <IssueCard
                        key={issue.issueId}
                        issue={issue}
                        detailTo={{
                          pathname: `/rehearsal/result/${response.portfolioId}/issues/${issue.issueId}`,
                          search: detailSearch,
                        }}
                        detailState={detailState}
                      />
                    ))
                  ) : (
                    <p className="rounded-control bg-surface-2 p-3 text-body text-text-3">
                      이 데이터셋에서 해당 기간과 겹치는 게시 이슈를 찾지
                      못했어요.
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        ))}
      </div>
      <p className="mt-6 border-t border-border pt-4 text-caption text-text-4">
        제공 범위 {response.coverage.startDate} ~ {response.coverage.endDate} ·{' '}
        {response.coverage.note}
      </p>
    </Card>
  );
}

function IntervalSection({
  intervals,
}: {
  intervals: ExecutionResultResponse['intervals'];
}) {
  return (
    <Card className="mt-6">
      <h2 className="text-title text-text-1">주요 상승·하락 구간</h2>
      <p className="mt-2 text-body text-text-3">
        그래프의 번호와 같은 구간이며, 여러 기준이 겹치면 함께 표시합니다.
      </p>
      {intervals.length === 0 ? (
        <p className="mt-5 rounded-control bg-surface-2 p-4 text-body text-text-3">
          표시할 주요 변동 구간이 없어요.
        </p>
      ) : (
        <ol className="mt-5 grid gap-3 md:grid-cols-2">
          {intervals.map((interval, index) => (
            <li
              key={interval.intervalId}
              className="rounded-panel border border-border bg-surface-1 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-tint text-caption font-bold text-primary-hover">
                    {index + 1}
                  </span>
                  {interval.types.map((type) => (
                    <Badge
                      key={type}
                      variant={type === 'UP20' ? 'complete' : 'progress'}
                    >
                      {intervalNames[type]}
                    </Badge>
                  ))}
                </div>
                <strong
                  className={`shrink-0 text-subtitle ${valueTone(interval.returnRate)}`}
                >
                  {percent(interval.returnRate)}
                </strong>
              </div>
              <p className="mt-3 text-caption text-text-3">
                {dottedDate(interval.startDate)} ~{' '}
                {dottedDate(interval.endDate)}
              </p>
              {interval.assets.length > 0 && (
                <IntervalAssets assets={interval.assets} />
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Chapter 3는 리허설 결과 화면을 학습 모드로 재사용한다. 문구와 이동 경로만 다르고 API는 같다. */
export default function RehearsalResultPage({ mode }: { mode?: 'learning' }) {
  const { portfolioId: rawPortfolioId } = useParams();
  const { session } = useAuth();
  const portfolioId = Number(rawPortfolioId);
  const validPortfolioId = Number.isSafeInteger(portfolioId) && portfolioId > 0;

  // 학습 결과는 전략을 확정해 실행한 뒤에만 열린다. 수료 기록이 없으면 결과를 조회하지 않고 홈으로 되돌린다.
  if (
    mode === 'learning' &&
    !readCompletedChapters(session?.userId).includes(3)
  )
    return <Navigate to="/home" replace />;

  return (
    <RehearsalResultPageContent
      key={rawPortfolioId}
      portfolioId={portfolioId}
      validPortfolioId={validPortfolioId}
      learning={mode === 'learning'}
    />
  );
}

function RehearsalResultPageContent({
  portfolioId,
  validPortfolioId,
  learning,
}: {
  portfolioId: number;
  validPortfolioId: boolean;
  learning: boolean;
}) {
  const [execution, setExecution] = useState<ExecutionResultResponse | null>(
    null,
  );
  const [resultLoading, setResultLoading] = useState(validPortfolioId);
  const [resultError, setResultError] = useState<unknown>(null);
  const [resultRetry, setResultRetry] = useState(0);
  const [graph, setGraph] = useState<ResultGraphResponse | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [graphRetry, setGraphRetry] = useState(0);
  const [issues, setIssues] = useState<ResultIssuesResponse | null>(null);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesError, setIssuesError] = useState<string | null>(null);
  const [issuesRetry, setIssuesRetry] = useState(0);
  const [comparisons, setComparisons] = useState<ResultComparison[] | null>(
    null,
  );
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [comparisonRetry, setComparisonRetry] = useState(0);
  // 겹쳐 보기는 비교 Portfolio의 그래프를 따로 조회한다. 화면에 머무는 동안만 유지한다.
  const [overlay, setOverlay] = useState<OverlayState | null>(null);
  const overlayRequest = useRef<AbortController | null>(null);
  useEffect(() => () => overlayRequest.current?.abort(), []);
  // 저장 상태는 결과 조회 응답에 없다. 이번 화면에서 저장했거나 서버가 중복이라고 답한 경우만 안다.
  // portfolioId를 함께 들고 있어야 다른 결과로 이동했을 때 이전 안내가 남지 않는다.
  const [saveState, setSaveState] = useState<SaveState | null>(null);
  const save = saveState?.portfolioId === portfolioId ? saveState : null;
  // 수료 기록은 전략을 실행한 시점에 이미 남았다. 이 팝업은 축하와 다음 단계 안내만 맡는다.
  const [completionOpen, setCompletionOpen] = useState(false);
  const patchSave = useCallback(
    (patch: Partial<Omit<SaveState, 'portfolioId'>>) => {
      setSaveState((current) => ({
        ...emptySave,
        ...(current?.portfolioId === portfolioId ? current : {}),
        ...patch,
        portfolioId,
      }));
    },
    [portfolioId],
  );

  const reloadResult = useCallback(() => {
    setExecution(null);
    setResultError(null);
    setResultLoading(true);
    setGraph(null);
    setIssues(null);
    setResultRetry((value) => value + 1);
  }, []);
  const reloadGraph = useCallback(() => {
    setGraph(null);
    setGraphError(null);
    setGraphLoading(true);
    setGraphRetry((value) => value + 1);
  }, []);
  const reloadIssues = useCallback(() => {
    setIssues(null);
    setIssuesError(null);
    setIssuesLoading(true);
    setIssuesRetry((value) => value + 1);
  }, []);
  const reloadComparison = useCallback(() => {
    setComparisons(null);
    setComparisonError(null);
    setComparisonLoading(true);
    setComparisonRetry((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!validPortfolioId) return;
    const controller = new AbortController();
    void loadRehearsalResult(portfolioId, controller.signal)
      .then((response) => {
        if (response.portfolioId !== portfolioId) {
          throw new Error('요청한 포트폴리오와 다른 결과가 반환되었습니다.');
        }
        setGraph(null);
        setGraphError(null);
        setGraphLoading(true);
        setIssues(null);
        setIssuesError(null);
        setIssuesLoading(true);
        setComparisons(null);
        setComparisonError(null);
        setComparisonLoading(true);
        overlayRequest.current?.abort();
        setOverlay(null);
        setExecution(response);
      })
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setResultError(cause);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setResultLoading(false);
      });
    return () => controller.abort();
  }, [portfolioId, resultRetry, validPortfolioId]);

  useEffect(() => {
    if (!execution || execution.portfolioId !== portfolioId) return;
    const controller = new AbortController();
    void getResultGraph(portfolioId, controller.signal)
      .then((response) => {
        if (!validGraph(response, execution)) {
          throw new Error('자산곡선 데이터가 결과와 일치하지 않습니다.');
        }
        setGraph(response);
      })
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setGraphError(
            cause instanceof Error
              ? cause.message
              : '일별 평가금액을 불러오지 못했어요.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setGraphLoading(false);
      });
    return () => controller.abort();
  }, [execution, graphRetry, portfolioId]);

  useEffect(() => {
    if (!execution || execution.portfolioId !== portfolioId) return;
    const controller = new AbortController();
    void getResultComparison(portfolioId, controller.signal)
      .then((response) => {
        if (response.portfolioId !== portfolioId) {
          throw new Error('요청한 포트폴리오와 다른 비교가 반환되었습니다.');
        }
        setComparisons(response.comparisons);
      })
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setComparisonError(
            cause instanceof Error
              ? cause.message
              : '같은 조건 비교를 불러오지 못했어요.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setComparisonLoading(false);
      });
    return () => controller.abort();
  }, [comparisonRetry, execution, portfolioId]);

  useEffect(() => {
    if (!execution || execution.portfolioId !== portfolioId) return;
    const controller = new AbortController();
    void getResultIssues(portfolioId, controller.signal)
      .then(setIssues)
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setIssuesError(
            cause instanceof Error
              ? cause.message
              : '경제 이슈를 불러오지 못했어요.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIssuesLoading(false);
      });
    return () => controller.abort();
  }, [execution, issuesRetry, portfolioId]);

  const resultName = learning ? '학습 결과' : '리허설 결과';
  const setupLink = (
    <Link
      to={learning ? '/learning/chapters/3' : '/rehearsal'}
      className={buttonClassName()}
    >
      {learning ? '전략 확정 화면으로' : '리허설 설정으로'}
    </Link>
  );

  if (!validPortfolioId) {
    return (
      <EmptyState
        headingLevel={1}
        title={`확인할 ${resultName}가 없어요`}
        description={
          learning
            ? '올바른 결과 주소인지 확인하거나 전략을 다시 확정해 주세요.'
            : '올바른 결과 주소인지 확인하거나 리허설을 다시 설정해 주세요.'
        }
        action={setupLink}
      />
    );
  }

  if (resultLoading) {
    return (
      <Card
        className="flex min-h-56 items-center justify-center gap-3"
        role="status"
      >
        <Spinner />
        <p className="text-body text-text-2">{resultName}를 불러오고 있어요.</p>
      </Card>
    );
  }

  if (resultError) {
    const notFound =
      resultError instanceof ApiError && resultError.status === 404;
    if (notFound) {
      return (
        <EmptyState
          headingLevel={1}
          title={`저장된 ${resultName}를 찾지 못했어요`}
          description="결과가 없거나 더 이상 조회할 수 없는 포트폴리오예요."
          action={setupLink}
        />
      );
    }
    const forbidden =
      resultError instanceof ApiError && resultError.status === 403;
    return (
      <ErrorState
        headingLevel={1}
        title={
          forbidden
            ? `이 ${resultName}를 볼 수 없어요`
            : `${resultName}를 불러오지 못했어요`
        }
        description={
          resultError instanceof Error
            ? resultError.message
            : '잠시 후 다시 시도해 주세요.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            {!forbidden && (
              <Button onClick={reloadResult}>결과 다시 불러오기</Button>
            )}
            <Link
              to={learning ? '/learning/chapters/3' : '/rehearsal'}
              className={buttonClassName({ variant: 'secondary' })}
            >
              {learning ? '전략 확정 화면으로' : '설정으로'}
            </Link>
          </div>
        }
      />
    );
  }

  if (!execution) return null;
  const startRatios = allocationRatios(execution.portfolio);
  const myTotalAmount = execution.portfolio.totalAmount;
  const actualPeriodDiffers =
    execution.portfolio.startDate !== execution.result.actualStartDate ||
    execution.portfolio.endDate !== execution.result.actualEndDate;

  function toggleOverlay(comparisonPortfolioId: number) {
    overlayRequest.current?.abort();
    if (overlay?.portfolioId === comparisonPortfolioId) {
      setOverlay(null);
      return;
    }
    const comparison = comparisons?.find(
      (item) => item.portfolio.portfolioId === comparisonPortfolioId,
    );
    if (!comparison) return;
    const label = comparisonName(comparison.comparisonType);
    // 두 곡선은 같은 축을 쓴다. 초기 투자금이 다르면 겹쳐 그리는 순간 비교가 아니라 착시다.
    if (comparison.portfolio.totalAmount !== myTotalAmount) {
      setOverlay({
        portfolioId: comparisonPortfolioId,
        label,
        graph: null,
        error: '초기 투자금이 달라 이 배분은 그래프에 겹쳐 볼 수 없어요.',
      });
      return;
    }
    setOverlay({
      portfolioId: comparisonPortfolioId,
      label,
      graph: null,
      error: null,
    });
    const controller = new AbortController();
    overlayRequest.current = controller;
    void getResultGraph(comparisonPortfolioId, controller.signal)
      .then((graph) => {
        if (graph.portfolioId !== comparisonPortfolioId) {
          throw new Error('요청한 비교와 다른 그래프가 반환되었습니다.');
        }
        setOverlay((current) =>
          current?.portfolioId === comparisonPortfolioId
            ? { ...current, graph }
            : current,
        );
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === 'AbortError')
          return;
        setOverlay((current) =>
          current?.portfolioId === comparisonPortfolioId
            ? {
                ...current,
                error:
                  cause instanceof Error
                    ? cause.message
                    : '비교 그래프를 불러오지 못했어요.',
              }
            : current,
        );
      });
  }

  async function submitSave(title: string) {
    patchSave({ saving: true, error: null });
    try {
      await saveRehearsalResult({ portfolioId, title });
      patchSave({ open: false, saving: false, notice: '보관함에 저장했어요.' });
    } catch (cause) {
      // 서버가 조건부 UPDATE로 중복 저장을 막는다. 409는 실패가 아니라 이미 저장된 상태다.
      const alreadySaved =
        cause instanceof ApiError && cause.code === 'PORTFOLIO_ALREADY_SAVED';
      patchSave(
        alreadySaved
          ? {
              open: false,
              saving: false,
              notice: '이미 보관함에 저장된 전략이에요.',
            }
          : {
              saving: false,
              error:
                cause instanceof Error
                  ? cause.message
                  : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
            },
      );
    }
  }

  return (
    <section className={learning ? 'pb-28 lg:pb-0' : undefined}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {learning ? (
            <>
              <Badge>Chapter 3 · 학습 결과</Badge>
              <h1 className="mt-3 text-display text-text-1">
                당시 정보만 보고 정한 전략은 이렇게 움직였어요
              </h1>
              <p className="mt-2 text-caption text-text-3">
                결정 기준 시각 {SCENARIO.decisionTime} · 학습용 평가 기간{' '}
                {dottedDate(execution.result.actualStartDate)} –{' '}
                {dottedDate(execution.result.actualEndDate)} (고정)
              </p>
            </>
          ) : (
            <>
              <p className="text-caption font-semibold text-primary">
                리허설 결과
              </p>
              <h1 className="mt-1 text-display text-text-1">
                과거 시장에서의 전략 결과예요.
              </h1>
              <p className="mt-2 text-body text-text-3">
                {dottedDate(execution.result.actualStartDate)} ~{' '}
                {dottedDate(execution.result.actualEndDate)}
              </p>
            </>
          )}
        </div>
        {learning ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => setCompletionOpen(true)}>학습 완료</Button>
            {/* 모바일은 하단 고정 바에 같은 링크가 있어 헤더에서는 감춘다. */}
            <div className="hidden md:block">
              <Link
                to="/home"
                className={buttonClassName({ variant: 'secondary' })}
              >
                홈으로 이동
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {save?.notice ? (
              <p role="status" className="text-caption text-text-3">
                {save.notice}
              </p>
            ) : (
              <Button onClick={() => patchSave({ open: true, error: null })}>
                이 전략 저장하기
              </Button>
            )}
            <Link
              to="/rehearsal"
              className={buttonClassName({ variant: 'secondary' })}
            >
              다시 설정하기
            </Link>
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="col-span-2 sm:col-span-1">
          <p className="text-caption text-text-3">최종 평가금액</p>
          <strong className="mt-2 block text-title text-text-1">
            {manwon(execution.result.finalValue)}
          </strong>
        </Card>
        <Card>
          <p className="text-caption text-text-3">전체 수익률</p>
          <strong
            className={`mt-2 block text-title ${valueTone(execution.result.returnRate)}`}
          >
            {percent(execution.result.returnRate)}
          </strong>
        </Card>
        <Card>
          <p className="text-caption text-text-3">최대 낙폭</p>
          <strong className="mt-2 block text-title text-primary-hover">
            {percent(execution.result.maxDrawdown)}
          </strong>
        </Card>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
        <Card>
          {graphLoading && (
            <div
              className="flex min-h-80 items-center justify-center gap-3"
              role="status"
            >
              <Spinner />
              <p className="text-body text-text-2">
                일별 평가금액을 불러오고 있어요.
              </p>
            </div>
          )}
          {!graphLoading && graphError && (
            <ErrorState
              title="그래프를 불러오지 못했어요"
              description={graphError}
              action={
                <Button onClick={reloadGraph}>그래프 다시 불러오기</Button>
              }
            />
          )}
          {!graphLoading && !graphError && graph && (
            <ResultValueChart
              // 다른 결과로 바뀌면 이전 그래프의 선택 지점을 요약에 남기지 않는다.
              key={graph.resultId}
              graph={graph}
              intervals={execution.intervals}
              initialAmount={execution.portfolio.totalAmount}
              overlay={
                overlay?.graph
                  ? { label: overlay.label, points: overlay.graph.points }
                  : undefined
              }
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="text-subtitle text-text-1">전략 요약</h2>
            <dl className="mt-4 space-y-3 text-body">
              {learning && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-3">출처</dt>
                  <dd className="font-semibold text-text-1">Chapter 3</dd>
                </div>
              )}
              <div>
                <dt className="text-caption text-text-3">요청 기간</dt>
                <dd className="mt-0.5 text-text-1">
                  {dottedDate(execution.portfolio.startDate)} ~{' '}
                  {dottedDate(execution.portfolio.endDate)}
                </dd>
              </div>
              {actualPeriodDiffers && (
                <div>
                  <dt className="text-caption text-text-3">실제 적용 기간</dt>
                  <dd className="mt-0.5 text-text-1">
                    {dottedDate(execution.result.actualStartDate)} ~{' '}
                    {dottedDate(execution.result.actualEndDate)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">투자금</dt>
                <dd className="font-semibold text-text-1">
                  {manwon(execution.portfolio.totalAmount)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">운용 방식</dt>
                <dd className="text-right text-text-1">일시 투자 · 보유</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">리밸런싱</dt>
                <dd className="text-text-1">없음</dd>
              </div>
            </dl>
          </Card>
          <Card>
            <h2 className="text-subtitle text-text-1">시작 자산 비중</h2>
            <div className="mt-4">
              <AllocationList ratios={startRatios} />
            </div>
          </Card>
          <Card>
            <h2 className="text-subtitle text-text-1">최종 자산 비중</h2>
            <div className="mt-4">
              <AllocationList ratios={execution.result.endAssetRatios} />
            </div>
          </Card>
        </div>
      </div>

      <IntervalSection intervals={execution.intervals} />

      {comparisonLoading && (
        <Card className="mt-6 flex items-center gap-3" role="status">
          <Spinner />
          <p className="text-body text-text-2">
            같은 조건 비교를 불러오고 있어요.
          </p>
        </Card>
      )}
      {!comparisonLoading && comparisonError && (
        <ErrorState
          className="mt-6"
          title="같은 조건 비교를 불러오지 못했어요"
          description={comparisonError}
          action={
            <Button onClick={reloadComparison}>비교 다시 불러오기</Button>
          }
        />
      )}
      {!comparisonLoading && !comparisonError && comparisons && (
        <>
          <ComparisonSection
            comparisons={comparisons}
            mine={startRatios}
            overlaidPortfolioId={overlay?.portfolioId ?? null}
            onToggleOverlay={toggleOverlay}
          />
          {overlay?.error && (
            <p role="alert" className="mt-2 text-caption text-error-text">
              {overlay.error}
            </p>
          )}
        </>
      )}

      <Card className="mt-6 border-warning-border bg-warning-bg">
        <p className="text-body text-warning-text">
          과거 성과는 미래 수익을 보장하지 않으며, 세금·수수료·시장 충격에 따라
          실제 결과와 달라질 수 있습니다.
        </p>
      </Card>

      {issuesLoading && (
        <Card className="mt-6 flex items-center gap-3" role="status">
          <Spinner />
          <p className="text-body text-text-2">
            구간별 경제 이슈를 불러오고 있어요.
          </p>
        </Card>
      )}
      {!issuesLoading && issuesError && (
        <ErrorState
          className="mt-6"
          title="경제 이슈를 불러오지 못했어요"
          description={issuesError}
          action={
            <Button onClick={reloadIssues}>경제 이슈 다시 불러오기</Button>
          }
        />
      )}
      {!issuesLoading && !issuesError && issues && (
        <IssuesSection
          response={issues}
          detailState={{
            execution,
            backTo: learning
              ? `/learning/chapters/3/result/${portfolioId}`
              : `/rehearsal/result/${portfolioId}`,
          }}
        />
      )}

      {learning && (
        <>
          <Card className="mt-6 flex items-center gap-4">
            <img
              src={queenAnt}
              alt="여왕개미 캐릭터"
              className="h-14 w-auto shrink-0 md:hidden"
            />
            <div>
              <h2 className="hidden text-subtitle text-text-1 md:block">
                학습 완료
              </h2>
              <p className="text-body text-text-2 md:mt-2">
                이 결과는 학습용이라 보관함에 저장되지 않아요. 이제 리허설에서
                기간과 투자금을 직접 정해 같은 방식으로 해 볼 수 있어요.
              </p>
            </div>
          </Card>
          <nav
            aria-label="Chapter 3 학습 결과 이동"
            className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:mt-6 lg:rounded-card lg:border"
          >
            <div className="mx-auto flex max-w-[75rem] gap-3 lg:justify-end">
              <Link
                to="/home"
                className={buttonClassName({
                  variant: 'secondary',
                  className: 'px-4',
                })}
              >
                홈으로 이동
              </Link>
              <Link
                to="/rehearsal"
                className={buttonClassName({
                  className: 'min-w-0 flex-1 lg:flex-none',
                })}
              >
                리허설로 이어가기
              </Link>
            </div>
          </nav>
        </>
      )}

      {learning && completionOpen && (
        <ChapterCompletionDialog
          badge="학습 전 과정 수료"
          image={queenAntPop}
          imageAlt="여왕개미 캐릭터"
          title={
            <>
              Chapter 3까지 다 수료해서
              {'\n'}여왕개미가 되었습니다!
            </>
          }
          description="당시 정보만 보고 정한 전략을 과거 시장에서 실행해 결과까지 읽었어요. 이제 리허설에서 기간과 투자금을 직접 정해 볼 수 있어요."
          rows={[
            { label: '마친 학습 화면', value: '11 / 11 화면' },
            {
              label: '확정한 전략',
              value: startRatios
                .map(
                  ({ type, ratio }) =>
                    `${assetGroupNames[type]} ${Math.round(ratio * 100)}`,
                )
                .join(' · '),
            },
            {
              label: '다음 단계',
              value: '리허설 · 기간과 투자금을 직접 정해요',
            },
          ]}
          primary={{ label: '리허설로 넘어가기', to: '/rehearsal' }}
          secondary={{ label: '홈으로 이동', to: '/home' }}
          disclaimer="캐릭터 단계는 학습 진행을 보여주는 장식이에요. 전략의 정답 여부나 성과를 평가한 결과가 아니에요."
          onClose={() => setCompletionOpen(false)}
        />
      )}

      {!learning && save?.open && (
        <SaveStrategyDialog
          period={`${dottedDate(execution.portfolio.startDate)} – ${dottedDate(
            execution.portfolio.endDate,
          )}`}
          totalAmount={manwon(execution.portfolio.totalAmount)}
          returnRate={percent(execution.result.returnRate)}
          maxDrawdown={percent(execution.result.maxDrawdown)}
          saving={save.saving}
          error={save.error}
          onClose={() => patchSave({ open: false })}
          onSave={(title) => void submitSave(title)}
        />
      )}
    </section>
  );
}
