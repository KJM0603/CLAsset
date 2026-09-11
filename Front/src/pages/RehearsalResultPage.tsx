import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { getResultIssues } from '@/features/rehearsal/api';
import {
  assetGroupNames,
  eventPeriod,
  eventTypeName,
} from '@/features/rehearsal/issueLabels';
import type {
  ExecutionResultResponse,
  IntervalType,
  MatchedEconomicIssue,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';

const intervalNames: Record<IntervalType, string> = {
  MDD: '최대 낙폭',
  DOWN20: '20거래일 최대 하락',
  UP20: '20거래일 최대 상승',
};

function isExecution(value: unknown): value is ExecutionResultResponse {
  if (typeof value !== 'object' || value === null) return false;
  const execution = value as Partial<ExecutionResultResponse>;
  return (
    Number.isSafeInteger(execution.portfolioId) &&
    Number.isSafeInteger(execution.resultId) &&
    typeof execution.result === 'object' &&
    execution.result !== null &&
    Array.isArray(execution.intervals)
  );
}

function percent(value: number) {
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;
}

function won(value: number) {
  return `${new Intl.NumberFormat('ko-KR').format(value)}원`;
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

export default function RehearsalResultPage() {
  const { portfolioId: rawPortfolioId } = useParams();
  const { state } = useLocation();
  const portfolioId = Number(rawPortfolioId);
  const execution =
    typeof state === 'object' && state !== null && 'execution' in state
      ? (state as { execution: unknown }).execution
      : null;
  const [issues, setIssues] = useState<ResultIssuesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  const reload = useCallback(() => {
    setIssues(null);
    setError(null);
    setLoading(true);
    setRetry((value) => value + 1);
  }, []);

  useEffect(() => {
    if (
      !Number.isSafeInteger(portfolioId) ||
      portfolioId <= 0 ||
      !isExecution(execution)
    ) {
      return;
    }
    const controller = new AbortController();
    void getResultIssues(portfolioId, controller.signal)
      .then(setIssues)
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
          setError(
            cause instanceof Error
              ? cause.message
              : '경제 이슈를 불러오지 못했어요.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [execution, portfolioId, retry]);

  if (
    !Number.isSafeInteger(portfolioId) ||
    portfolioId <= 0 ||
    !isExecution(execution)
  ) {
    return (
      <EmptyState
        headingLevel={1}
        title="확인할 리허설 결과가 없어요"
        description="리허설을 실행하면 결과와 구간별 경제 이슈를 확인할 수 있어요."
        action={
          <Link to="/rehearsal" className={buttonClassName()}>
            리허설 실행하기
          </Link>
        }
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-[var(--page-gutter)] py-8 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-caption font-semibold text-primary">리허설 결과</p>
          <h1 className="mt-1 text-display text-text-1">
            과거 시장에서의 전략 결과예요.
          </h1>
          <p className="mt-2 text-body text-text-3">
            {execution.result.actualStartDate} ~{' '}
            {execution.result.actualEndDate}
          </p>
        </div>
        <Link
          to="/rehearsal"
          className={buttonClassName({ variant: 'secondary' })}
        >
          다시 실행하기
        </Link>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-caption text-text-3">최종 평가금액</p>
          <strong className="mt-2 block text-title text-text-1">
            {won(execution.result.finalValue)}
          </strong>
        </Card>
        <Card>
          <p className="text-caption text-text-3">전체 수익률</p>
          <strong
            className={`mt-2 block text-title ${execution.result.returnRate >= 0 ? 'text-success-text' : 'text-error-text'}`}
          >
            {percent(execution.result.returnRate)}
          </strong>
        </Card>
        <Card>
          <p className="text-caption text-text-3">최대 낙폭</p>
          <strong className="mt-2 block text-title text-error-text">
            {percent(execution.result.maxDrawdown)}
          </strong>
        </Card>
      </div>

      {loading && (
        <Card className="mt-6 flex items-center gap-3" role="status">
          <Spinner />
          <p className="text-body text-text-2">
            구간별 경제 이슈를 불러오고 있어요.
          </p>
        </Card>
      )}
      {!loading && error && (
        <ErrorState
          className="mt-6"
          title="경제 이슈를 불러오지 못했어요"
          description={error}
          action={<Button onClick={reload}>다시 불러오기</Button>}
        />
      )}
      {!loading && !error && issues && (
        <IssuesSection response={issues} detailState={{ execution }} />
      )}
    </main>
  );
}
