export interface CalculationPolicy {
  id: string | null;
  status: 'RECORDED' | 'UNKNOWN';
  details: string[];
  limit: string;
}

const unknownPolicy =
  '이 결과에 기록된 계산 정책을 확인할 수 없어 배당·수수료·세금 반영 여부를 단정할 수 없어요.';

/** Policy comes from this result, never from a version label or the current app version. */
export default function CalculationPolicyNotice({
  policy,
  compact = false,
}: {
  policy?: CalculationPolicy | null;
  compact?: boolean;
}) {
  const recorded =
    policy?.status === 'RECORDED' &&
    typeof policy.id === 'string' &&
    Array.isArray(policy.details) &&
    policy.details.length > 0 &&
    policy.details.every((detail) => typeof detail === 'string') &&
    typeof policy.limit === 'string';
  const content = (
    <>
      {recorded && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-caption text-text-2">
          {policy.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-caption text-text-3">
        {recorded ? policy.limit : unknownPolicy}
      </p>
    </>
  );
  if (compact) {
    return (
      <details className="mt-4 border-t border-border pt-3">
        <summary className="cursor-pointer text-caption font-semibold text-text-2">
          계산 기준 · {recorded ? '기록됨' : '확인 필요'}
        </summary>
        {content}
      </details>
    );
  }
  return (
    <section
      aria-label="이 결과의 계산 기준"
      className="mt-4 rounded-panel border border-border bg-surface-1 p-4"
    >
      <h2 className="text-body font-semibold text-text-1">
        계산 기준 · {recorded ? '기록됨' : '확인 필요'}
      </h2>
      {content}
    </section>
  );
}
