import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import ResultValueChart from '@/features/rehearsal/ResultValueChart';
import {
  getResultGraph,
  getResultIssues,
  loadRehearsalResult,
} from '@/features/rehearsal/api';
import {
  assetGroupNames,
  eventPeriod,
  eventTypeName,
} from '@/features/rehearsal/issueLabels';
import type {
  ExecutionResultResponse,
  AssetGroup,
  IntervalType,
  MatchedEconomicIssue,
  ResultGraphResponse,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';

const intervalNames: Record<IntervalType, string> = {
  MDD: '최대 낙폭',
  DOWN20: '20거래일 최대 하락',
  UP20: '20거래일 최대 상승',
};

function percent(value: number) {
  if (value === 0) return '0.0%';
  return `${value > 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(1)}%`;
}

function manwon(value: number) {
  const amount = value / 10_000;
  return `${new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 1,
  }).format(amount)}만원`;
}

function dottedDate(value: string) {
  return value.replaceAll('-', '.');
}

function valueTone(value: number) {
  return value > 0
    ? 'text-error-text'
    : value < 0
      ? 'text-primary-hover'
      : 'text-text-2';
}

const assetGroups: Array<{
  type: AssetGroup;
  color: string;
}> = [
  { type: 'STOCK', color: 'var(--color-asset-stock)' },
  { type: 'BOND', color: 'var(--color-asset-bond)' },
  { type: 'GOLD', color: 'var(--color-asset-gold)' },
  { type: 'CASH', color: 'var(--color-asset-cash)' },
];

function initialRatios(execution: ExecutionResultResponse) {
  return assetGroups.map(({ type }) => ({
    type,
    ratio:
      execution.portfolio.assets
        .filter((asset) =>
          type === 'STOCK'
            ? asset.type === 'ETF' || asset.type === 'STOCK'
            : asset.type === type,
        )
        .reduce((sum, asset) => sum + asset.amount, 0) /
      execution.portfolio.totalAmount,
  }));
}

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
          {issue.confirmedFacts.map((fact) => (
            <li key={fact}>· {fact}</li>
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
                  {assetGroupNames[path.type]}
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

function AllocationList({
  ratios,
}: {
  ratios: Array<{ type: AssetGroup; ratio: number }>;
}) {
  return (
    <ul className="space-y-3">
      {assetGroups.map(({ type, color }) => {
        const ratio = ratios.find((item) => item.type === type)?.ratio ?? 0;
        return (
          <li key={type}>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-body text-text-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                {assetGroupNames[type]}
              </span>
              <strong className="text-body text-text-1">
                {(ratio * 100).toFixed(1)}%
              </strong>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, ratio * 100))}%`,
                  background: color,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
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
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export default function RehearsalResultPage() {
  const { portfolioId: rawPortfolioId } = useParams();
  const portfolioId = Number(rawPortfolioId);
  const validPortfolioId = Number.isSafeInteger(portfolioId) && portfolioId > 0;

  return (
    <RehearsalResultPageContent
      key={rawPortfolioId}
      portfolioId={portfolioId}
      validPortfolioId={validPortfolioId}
    />
  );
}

function RehearsalResultPageContent({
  portfolioId,
  validPortfolioId,
}: {
  portfolioId: number;
  validPortfolioId: boolean;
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

  if (!validPortfolioId) {
    return (
      <EmptyState
        headingLevel={1}
        title="확인할 리허설 결과가 없어요"
        description="올바른 결과 주소인지 확인하거나 리허설을 다시 설정해 주세요."
        action={
          <Link to="/rehearsal" className={buttonClassName()}>
            리허설 설정으로
          </Link>
        }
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
        <p className="text-body text-text-2">리허설 결과를 불러오고 있어요.</p>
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
          title="저장된 리허설 결과를 찾지 못했어요"
          description="결과가 없거나 더 이상 조회할 수 없는 포트폴리오예요."
          action={
            <Link to="/rehearsal" className={buttonClassName()}>
              리허설 설정으로
            </Link>
          }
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
            ? '이 리허설 결과를 볼 수 없어요'
            : '리허설 결과를 불러오지 못했어요'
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
              to="/rehearsal"
              className={buttonClassName({ variant: 'secondary' })}
            >
              설정으로
            </Link>
          </div>
        }
      />
    );
  }

  if (!execution) return null;
  const startRatios = initialRatios(execution);
  const actualPeriodDiffers =
    execution.portfolio.startDate !== execution.result.actualStartDate ||
    execution.portfolio.endDate !== execution.result.actualEndDate;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-caption font-semibold text-primary">리허설 결과</p>
          <h1 className="mt-1 text-display text-text-1">
            과거 시장에서의 전략 결과예요.
          </h1>
          <p className="mt-2 text-body text-text-3">
            {dottedDate(execution.result.actualStartDate)} ~{' '}
            {dottedDate(execution.result.actualEndDate)}
          </p>
        </div>
        <Link
          to="/rehearsal"
          className={buttonClassName({ variant: 'secondary' })}
        >
          다시 설정하기
        </Link>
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
              graph={graph}
              intervals={execution.intervals}
              initialAmount={execution.portfolio.totalAmount}
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="text-subtitle text-text-1">전략 요약</h2>
            <dl className="mt-4 space-y-3 text-body">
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
        <IssuesSection response={issues} detailState={{ execution }} />
      )}
    </section>
  );
}
