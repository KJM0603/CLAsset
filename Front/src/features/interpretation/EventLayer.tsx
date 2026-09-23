import { useId, type ReactNode } from 'react';
import Spinner from '@/components/ui/Spinner';
import { dottedDate } from '@/features/rehearsal/format';
import IssueSelectionHint from '@/features/rehearsal/IssueSelectionHint';
import type { ResultIssuesResponse } from '@/features/rehearsal/types';
import { ConceptCard } from './ConceptCard';
import IssueSummary from './IssueSummary';
import { eventConceptIds, isDefined, issueDetailLink } from './model';
import type { Concept, InterpretationScope } from './types';

export interface EventLayerProps {
  scope: InterpretationScope;
  portfolioId: number;
  /** 결과 화면이 이미 조회한 `/api/result/issues` 응답. 사건 층을 위해 따로 부르지 않는다. */
  issues: ResultIssuesResponse | null;
  issuesLoading: boolean;
  issuesError: string | null;
  issueDetailState: unknown;
  concepts: Concept[];
  eventConceptLinks: Record<string, string[]>;
  /** 설명 층에 이미 나오는 개념. 사건 층에서 같은 카드를 다시 보여주지 않는다. */
  shownConceptIds: string[];
}

const noticeTones = {
  neutral: 'bg-surface-2 text-text-3',
  warning: 'bg-warning-bg text-warning-text',
  error: 'bg-error-bg text-error-text',
} as const;

function Notice({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof noticeTones;
  children: ReactNode;
}) {
  return (
    <p className={`rounded-control p-3 text-body ${noticeTones[tone]}`}>
      {children}
    </p>
  );
}

function outOfRangeText(coverage: ResultIssuesResponse['coverage']) {
  return coverage.startDate && coverage.endDate
    ? `경제 이슈는 ${dottedDate(coverage.startDate)} ~ ${dottedDate(coverage.endDate)} 자료만 있어요. 이 구간은 그 범위 밖이에요.`
    : '이 구간은 경제 이슈 제공 범위 밖이에요.';
}

function EventBody({
  scope,
  portfolioId,
  issues,
  issuesLoading,
  issuesError,
  issueDetailState,
  concepts,
  eventConceptLinks,
  shownConceptIds,
}: EventLayerProps) {
  if (scope.intervalId === null) {
    return (
      <Notice>
        사건은 구간마다 날짜가 겹친 경제 이슈로 보여줘요. 위에서 구간을 골라
        보세요.
      </Notice>
    );
  }
  if (issuesError) {
    return (
      <Notice tone="error">
        경제 이슈를 불러오지 못했어요. 아래 경제 이슈에서 다시 시도해 주세요.
      </Notice>
    );
  }
  if (issuesLoading || !issues) {
    return (
      <div role="status" className="flex items-center gap-2 text-body">
        <Spinner decorative size="sm" />
        <span className="text-text-2">경제 이슈를 불러오고 있어요.</span>
      </div>
    );
  }
  if (issues.dataStatus === 'NOT_AVAILABLE') {
    return (
      <Notice>
        경제 이슈 자료를 준비하고 있어요. 계산으로 확인한 사실과 가능한 설명은
        그대로 볼 수 있어요.
      </Notice>
    );
  }
  const interval = issues.intervals.find(
    (item) => item.intervalId === scope.intervalId,
  );
  if (interval?.coverageStatus === 'OUT_OF_RANGE') {
    return <Notice>{outOfRangeText(issues.coverage)}</Notice>;
  }
  const matched = interval?.issues ?? [];
  const shown = new Set(shownConceptIds);
  const linkedConcepts = eventConceptIds(matched, eventConceptLinks)
    .filter((conceptId) => !shown.has(conceptId))
    .map((conceptId) => concepts.find((concept) => concept.id === conceptId))
    .filter(isDefined);

  return (
    <div className="space-y-3">
      {interval?.coverageStatus === 'PARTIAL' && (
        <Notice tone="warning">
          이 구간은 일부 날짜의 경제 이슈만 제공돼요.
        </Notice>
      )}
      {matched.length === 0 ? (
        <Notice>이 구간과 날짜가 겹치는 게시 이슈가 없어요.</Notice>
      ) : (
        <ul className="space-y-3">
          {matched.map((issue) => (
            <li key={issue.issueId}>
              <IssueSummary
                issue={issue}
                detailTo={issueDetailLink(
                  portfolioId,
                  issue.issueId,
                  issues.issueDataVersion,
                )}
                detailState={issueDetailState}
              />
            </li>
          ))}
        </ul>
      )}
      {linkedConcepts.length > 0 && (
        <div>
          <p className="text-caption font-semibold text-text-2">
            사건과 함께 읽을 개념
          </p>
          <div className="mt-2 space-y-3">
            {linkedConcepts.map((concept) => (
              <ConceptCard key={concept.id} concept={concept} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 두 번째 층. 날짜가 겹친 경제 이슈만 보여주며 가격 변화의 원인으로 단정하지 않는다. */
export default function EventLayer(props: EventLayerProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-subtitle text-text-1">
        출처로 확인한 사건
        <IssueSelectionHint
          matchingPolicyVersion={props.issues?.matchingPolicyVersion}
        />
      </h3>
      <p className="mt-1 text-caption text-text-3">
        이 구간과 날짜가 겹친 경제 이슈를 출처와 함께 보여줘요.
      </p>
      <p className="mt-1 text-caption font-semibold text-text-2">
        원인이라고 확인된 것은 아니에요.
      </p>
      <div className="mt-3">
        <EventBody {...props} />
      </div>
    </section>
  );
}
