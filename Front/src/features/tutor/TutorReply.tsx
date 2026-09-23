import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import { LearningRefLink } from '@/features/interpretation/ConceptCard';
import {
  findIssue,
  isDefined,
  issueDetailLink,
} from '@/features/interpretation/model';
import { renderWithFacts } from '@/features/interpretation/renderWithFacts';
import type {
  Concept,
  InterpretationFact,
  InterpretationScope,
  Misconception,
} from '@/features/interpretation/types';
import { eventPeriod } from '@/features/rehearsal/issueLabels';
import type {
  MatchedEconomicIssue,
  ResultIssuesResponse,
} from '@/features/rehearsal/types';
import type {
  TutorKnowledgeReference,
  TutorSource,
  TutorTurnResponse,
} from './types';

const sourceBadges: Record<
  TutorSource,
  { label: string; variant: BadgeVariant }
> = {
  SERVER_POLICY: { label: '이 결과의 계산 기준', variant: 'complete' },
  REVIEWED_MATERIAL: { label: '검수된 학습 자료', variant: 'complete' },
  LLM: { label: 'AI 답변', variant: 'progress' },
  TEMPLATE_FALLBACK: { label: '준비된 설명', variant: 'locked' },
  TEMPLATE_REDIRECT: { label: '학습 안내', variant: 'complete' },
  TEMPLATE_ABSTAIN: { label: '추가 확인 필요', variant: 'locked' },
};

const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const;

const KNOWLEDGE_HOSTS = new Set([
  'www.bok.or.kr',
  'www.investor.gov',
  'www.who.int',
  'www.imf.org',
  'www.finra.org',
  'open.krx.co.kr',
  'kind.krx.co.kr',
  'm.krx.co.kr',
]);

function approvedKnowledgeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      KNOWLEDGE_HOSTS.has(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function KnowledgeFold({ reference }: { reference: TutorKnowledgeReference }) {
  return (
    <FoldedCard kind="설명 근거" title={reference.title}>
      <p className="text-caption text-text-4">적용 범위 · {reference.limit}</p>
      <ul className="mt-2 space-y-1 text-caption text-text-2">
        {reference.citations.map((citation) => {
          const url = approvedKnowledgeUrl(citation.url);
          return (
            <li key={citation.id}>
              {url ? (
                <a
                  {...NEW_TAB}
                  href={url}
                  className="text-primary-hover underline underline-offset-2"
                >
                  {citation.title}
                </a>
              ) : (
                <span>{citation.title}</span>
              )}
            </li>
          );
        })}
      </ul>
    </FoldedCard>
  );
}

/** 튜터 답이 ID로 가리키는 자료. 결과 화면이 이미 받은 해석 묶음과 경제 이슈 응답이다. */
export interface TutorReferences {
  portfolioId: number;
  scope: InterpretationScope;
  concepts: Concept[];
  misconceptions: Misconception[];
  issues: ResultIssuesResponse | null;
}

interface FoldedCardProps {
  kind: string;
  title: string;
  tone?: 'default' | 'warning';
  children: ReactNode;
}

/** 같은 카드가 결과 해석 섹션에 펼쳐져 있으므로 채팅 창에서는 제목만 보이고 누르면 펼친다. */
function FoldedCard({
  kind,
  title,
  tone = 'default',
  children,
}: FoldedCardProps) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const toneClassName =
    tone === 'warning'
      ? 'border-warning-border bg-warning-bg'
      : 'border-border bg-surface-1';
  return (
    <div className={`rounded-control border ${toneClassName}`}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? bodyId : undefined}
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-touch w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-caption font-semibold text-text-1"
      >
        <span className="min-w-0 break-words">
          {kind} · {title}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className={`size-4 shrink-0 text-text-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
        >
          <path
            d="M5 8l5 5 5-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {expanded && (
        <div id={bodyId} className="px-3 pb-3">
          {children}
        </div>
      )}
    </div>
  );
}

function ConceptFold({ concept }: { concept: Concept }) {
  return (
    <FoldedCard kind="개념" title={concept.title}>
      <p className="text-caption text-text-2">{concept.body}</p>
      <p className="mt-2 text-caption text-text-4">한계 · {concept.limit}</p>
      <LearningRefLink learningRef={concept.learningRef} newTab />
    </FoldedCard>
  );
}

function MisconceptionFold({
  misconception,
}: {
  misconception: Misconception;
}) {
  return (
    <FoldedCard kind="흔한 오해" title={misconception.claim} tone="warning">
      <p className="text-caption text-text-2">{misconception.correction}</p>
      <LearningRefLink learningRef={misconception.learningRef} newTab />
    </FoldedCard>
  );
}

interface IssueRowProps {
  issue: MatchedEconomicIssue;
  portfolioId: number;
  issueDataVersion: string | null;
}

/** 채팅 창의 사건 한 줄. 상세는 대화가 사라지지 않게 새 탭으로 연다. */
function IssueRow({ issue, portfolioId, issueDataVersion }: IssueRowProps) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface-1 px-3 py-2">
      <div className="min-w-0">
        <p className="text-caption font-semibold break-words text-text-1">
          {issue.title}
        </p>
        <p className="text-caption text-text-3">{eventPeriod(issue)}</p>
      </div>
      <Link
        {...NEW_TAB}
        to={issueDetailLink(portfolioId, issue.issueId, issueDataVersion)}
        aria-label={`${issue.title} 상세 보기`}
        className="inline-flex min-h-touch shrink-0 items-center text-caption font-semibold text-primary-hover underline-offset-2 hover:underline"
      >
        상세 보기
      </Link>
    </li>
  );
}

type TutorReplyProps = Omit<TutorReferences, 'portfolioId' | 'scope'> & {
  portfolioId?: number;
  scope: Pick<InterpretationScope, 'facts'>;
  response: TutorTurnResponse;
};

/** 답이 ID로 가리킨 사실·개념·오해·사건을 이미 가진 자료에서 찾는다. 없는 ID는 조용히 뺀다. */
function referencedBy({
  response,
  scope,
  concepts,
  misconceptions,
  issues,
}: TutorReplyProps) {
  const { explanation } = response;
  return {
    facts: (response.factIds ?? [])
      .map((id) => scope.facts.find((fact) => fact.id === id))
      .filter(isDefined),
    concepts: (explanation.conceptIds ?? [])
      .map((id) => concepts.find((concept) => concept.id === id))
      .filter(isDefined),
    misconceptions: (explanation.misconceptionIds ?? [])
      .map((id) => misconceptions.find((item) => item.id === id))
      .filter(isDefined),
    issues: (response.issueIds ?? [])
      .map((id) => findIssue(issues, id))
      .filter(isDefined),
  };
}

function ReplyFacts({
  facts,
  scope,
}: {
  facts: InterpretationFact[];
  scope: Pick<InterpretationScope, 'facts'>;
}) {
  if (facts.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-text-2">함께 본 계산 사실</p>
      <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-text-3 marker:text-text-4">
        {facts.map((fact) => (
          <li key={fact.id}>{renderWithFacts(fact.text, scope.facts)}</li>
        ))}
      </ul>
    </div>
  );
}

function ReplyIssues({
  matched,
  portfolioId,
  issues,
}: {
  matched: MatchedEconomicIssue[];
  portfolioId?: number;
  issues: ResultIssuesResponse | null;
}) {
  if (matched.length === 0 || portfolioId == null) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-text-2">출처로 확인한 사건</p>
      <ul className="mt-1 space-y-2">
        {matched.map((issue) => (
          <IssueRow
            key={issue.issueId}
            issue={issue}
            portfolioId={portfolioId}
            issueDataVersion={issues?.issueDataVersion ?? null}
          />
        ))}
      </ul>
    </div>
  );
}

/** 튜터 답 하나. 모든 문장은 텍스트로만 그리고, 숫자·개념·사건은 ID로 받아 이미 가진 자료로 그린다. */
export default function TutorReply(props: TutorReplyProps) {
  const { response, scope, portfolioId, issues } = props;
  const { explanation } = response;
  const badge = sourceBadges[response.source] ?? sourceBadges.LLM;
  const referenced = referencedBy(props);
  const hasCards =
    referenced.concepts.length + referenced.misconceptions.length > 0;

  return (
    <div className="rounded-panel border border-border bg-card p-3">
      <Badge variant={badge.variant}>{badge.label}</Badge>
      {response.notice && (
        <p className="mt-2 rounded-control bg-warning-bg p-2 text-caption text-warning-text">
          {response.notice}
        </p>
      )}
      {explanation.feedback && (
        <p className="mt-2 text-caption break-words text-text-1">
          {renderWithFacts(explanation.feedback, scope.facts)}
        </p>
      )}
      {explanation.body && (
        <p className="mt-2 text-caption break-words whitespace-pre-line text-text-2">
          {renderWithFacts(explanation.body, scope.facts)}
        </p>
      )}
      <ReplyFacts facts={referenced.facts} scope={scope} />
      {(response.source === 'LLM' || response.source === 'REVIEWED_MATERIAL') &&
        response.knowledge?.status === 'CITED' && (
          <div className="mt-3 space-y-2">
            {response.knowledge.references.map((reference) => (
              <KnowledgeFold key={reference.id} reference={reference} />
            ))}
          </div>
        )}
      {hasCards && (
        <div className="mt-3 space-y-2">
          {referenced.concepts.map((concept) => (
            <ConceptFold key={concept.id} concept={concept} />
          ))}
          {referenced.misconceptions.map((misconception) => (
            <MisconceptionFold
              key={misconception.id}
              misconception={misconception}
            />
          ))}
        </div>
      )}
      <ReplyIssues
        matched={referenced.issues}
        portfolioId={portfolioId}
        issues={issues}
      />
      {explanation.limit && (
        <p className="mt-3 text-xs text-text-4">
          한계 · {renderWithFacts(explanation.limit, scope.facts)}
        </p>
      )}
      {response.next && (
        <p className="mt-3 text-caption font-semibold break-words text-text-1">
          {renderWithFacts(response.next.text, scope.facts)}
        </p>
      )}
    </div>
  );
}
