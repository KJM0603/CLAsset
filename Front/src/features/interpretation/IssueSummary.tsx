import { Link } from 'react-router';
import { buttonClassName } from '@/components/ui/buttonStyles';
import FactSourceLinks from '@/features/rehearsal/FactSourceLinks';
import { eventPeriod } from '@/features/rehearsal/issueLabels';
import type { MatchedEconomicIssue } from '@/features/rehearsal/types';

interface IssueSummaryProps {
  issue: MatchedEconomicIssue;
  detailTo: { pathname: string; search: string };
  detailState: unknown;
}

/** 사건 층의 이슈 요약. 제목, 첫 번째 확인된 사실과 그 출처, 상세 링크만 보여준다. */
export default function IssueSummary({
  issue,
  detailTo,
  detailState,
}: IssueSummaryProps) {
  const [firstFact] = issue.confirmedFacts;
  return (
    <article className="rounded-panel border border-border bg-surface-1 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-body font-semibold text-text-1">{issue.title}</h4>
          <p className="mt-1 text-caption text-text-3">{eventPeriod(issue)}</p>
        </div>
        <Link
          to={detailTo}
          state={detailState}
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          aria-label={`${issue.title} 상세 보기`}
        >
          상세 보기
        </Link>
      </div>
      {firstFact !== undefined && (
        <div className="mt-2 text-body text-text-2">
          <p>· {firstFact}</p>
          <FactSourceLinks
            factIndex={0}
            factSourceLinks={issue.factSourceLinks}
          />
        </div>
      )}
    </article>
  );
}
