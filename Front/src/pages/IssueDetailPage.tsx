import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { ApiError } from '@/api/client';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { getIssueDetail } from '@/features/rehearsal/api';
import DataSourceNotice from '@/features/rehearsal/DataSourceNotice';
import FactSourceLinks from '@/features/rehearsal/FactSourceLinks';
import {
  assetGroupName,
  eventPeriod,
  eventScopeName,
  eventTypeName,
  macroVariableName,
} from '@/features/rehearsal/issueLabels';
import type { IssueDetailResponse } from '@/features/rehearsal/types';

function errorMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.code === 'ISSUE_NOT_FOUND')
      return '이 데이터셋 버전에서 해당 경제 이슈를 찾을 수 없어요.';
    if (cause.code === 'ISSUE_DATA_VERSION_NOT_FOUND')
      return '요청한 경제 이슈 데이터 버전이 없어요.';
    return cause.message;
  }
  return cause instanceof Error
    ? cause.message
    : '경제 이슈를 불러오지 못했어요.';
}

function ChipList({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-caption font-semibold text-text-2">{label}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item}>
            <Badge variant="locked">{item}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

function IssueDetail({ issue }: { issue: IssueDetailResponse }) {
  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="progress">{eventTypeName(issue.eventType)}</Badge>
        <Badge variant="locked">{eventScopeName(issue.eventScope)}</Badge>
        <span className="text-caption text-text-3">{eventPeriod(issue)}</span>
      </div>
      <h2 className="mt-4 text-title text-text-1">{issue.title}</h2>
      <p className="mt-2 text-body text-text-3">
        당시 있었던 사건을 설명하며, 수익률 변화의 원인을 단정하지 않아요.
      </p>

      <section className="mt-6">
        <h3 className="text-subtitle text-text-1">확인된 사실</h3>
        {issue.confirmedFacts.length > 0 ? (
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
        ) : (
          <p className="mt-2 text-body text-text-3">확인된 사실이 없어요.</p>
        )}
      </section>

      <div className="mt-6 grid gap-5 border-t border-border pt-5 sm:grid-cols-3">
        <ChipList
          label="경제 채널"
          items={issue.macroVariables.map(macroVariableName)}
        />
        <ChipList label="영향 산업" items={issue.affectedIndustries} />
        <ChipList
          label="관련 자산군"
          items={issue.relatedAssets.map(assetGroupName)}
        />
      </div>

      {issue.possibleImpactPaths.length > 0 && (
        <section className="mt-6 border-t border-border pt-5">
          <h3 className="text-subtitle text-text-1">당시 영향 가능 경로</h3>
          <ul className="mt-2 space-y-2 text-body text-text-2">
            {issue.possibleImpactPaths.map((path, index) => (
              <li key={`${path.type}-${index}`}>
                <strong className="text-text-1">
                  {assetGroupName(path.type)}
                </strong>{' '}
                · {path.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {issue.uncertainties.length > 0 && (
        <section className="mt-6 border-t border-border pt-5">
          <h3 className="text-subtitle text-text-1">불확실성</h3>
          <ul className="mt-2 space-y-1 text-body text-text-3">
            {issue.uncertainties.map((item) => (
              <li key={item}>· {item}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-6 border-t border-border pt-4 text-caption text-text-4">
        데이터셋 {issue.issueDataVersion} · 추출기{' '}
        {issue.verification.extractorVersion} · 의미 검수{' '}
        {issue.verification.semanticReviewPassed ? '통과' : '미통과'}
      </p>
    </Card>
  );
}

export default function IssueDetailPage() {
  const { portfolioId: rawPortfolioId, issueId: rawIssueId } = useParams();
  const [searchParams] = useSearchParams();
  const { state } = useLocation();
  const portfolioId = Number(rawPortfolioId);
  const issueId = Number(rawIssueId);
  const issueDataVersion = searchParams.get('issueDataVersion') ?? undefined;
  // 돌아갈 경로는 결과 화면이 state로 넘겨 준다. 없으면 URL의 결과로 되돌린다.
  const stateBackTo: unknown = (state as { backTo?: unknown } | null)?.backTo;
  const backTo =
    typeof stateBackTo === 'string'
      ? stateBackTo
      : `/rehearsal/result/${portfolioId}`;
  const validRoute =
    Number.isSafeInteger(portfolioId) &&
    portfolioId > 0 &&
    Number.isSafeInteger(issueId) &&
    issueId > 0;

  const [issue, setIssue] = useState<IssueDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  const reload = useCallback(() => {
    setIssue(null);
    setError(null);
    setLoading(true);
    setRetry((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!validRoute) return;
    const controller = new AbortController();
    void getIssueDetail(issueId, issueDataVersion, controller.signal)
      .then(setIssue)
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError'))
          setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [validRoute, issueId, issueDataVersion, retry]);

  if (!validRoute) {
    return (
      <EmptyState
        headingLevel={1}
        title="확인할 경제 이슈가 없어요"
        description="전략 실험실 결과 화면의 이슈 카드에서 상세로 들어와 주세요."
        action={
          <Link to="/rehearsal" className={buttonClassName()}>
            전략 실험실 실행하기
          </Link>
        }
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-[var(--page-gutter)] py-8 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-caption font-semibold text-primary">
            경제 이슈 상세
          </p>
          <h1 className="mt-1 text-display text-text-1">
            주요 변동 구간과 겹치는 경제 이슈예요.
          </h1>
        </div>
        <Link
          to={backTo}
          state={state}
          className={buttonClassName({ variant: 'secondary' })}
        >
          결과로 돌아가기
        </Link>
      </div>

      {loading && (
        <Card className="mt-6 flex items-center gap-3" role="status">
          <Spinner />
          <p className="text-body text-text-2">경제 이슈를 불러오고 있어요.</p>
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
      {!loading && !error && issue && <IssueDetail issue={issue} />}
      <DataSourceNotice className="mt-6" />
    </main>
  );
}
