import HintPopover from '@/components/ui/HintPopover';

interface IssueSelectionHintProps {
  /** 결과에 고정된 매칭 정책. 응답을 받기 전이거나 모르는 값이면 현재 기본 정책으로 읽는다. */
  matchingPolicyVersion?: string | null;
}

/** 서버 IssueMatcher.DATE_OVERLAP_V1. 정책이 고정된 옛 결과에서만 온다. */
const LEGACY_POLICY = 'DATE_OVERLAP_V1';

/**
 * 경제 이슈 제목 옆 (i). 뉴스가 어디서 와서 어떤 순서로 골라졌는지를 짧게 적는다.
 * 순서 문장은 서버 IssueMatcher의 정렬 키를 그대로 옮긴 것이라 정책이 바뀌면 함께 고친다.
 * 제목(h2·h3) 안에 들어가므로 목록 대신 줄 단위 span으로 쓴다.
 */
export default function IssueSelectionHint({
  matchingPolicyVersion,
}: IssueSelectionHintProps) {
  const legacy = matchingPolicyVersion === LEGACY_POLICY;
  const lines = [
    '전 세계 뉴스 색인(GDELT)에서 한국 경제와 관련된 기사만 거르고, 같은 사건을 다룬 기사는 하나로 묶어요.',
    'AI가 대표 기사 본문을 읽고 사실을 정리해요. 사실마다 원문 링크를 달아 직접 확인할 수 있어요.',
    legacy
      ? '구간과 날짜가 하루 이상 겹친 사건 중 겹친 날이 긴 순서로 최대 3개를 보여줘요.'
      : '구간과 날짜가 하루 이상 겹친 사건 중 평소보다 보도가 급증한 사건, 다룬 언론사가 많은 사건, 기사가 많은 사건 순으로 최대 3개를 보여줘요.',
    ...(legacy
      ? []
      : [
          '시장이 크게 올랐다·내렸다는 보도 자체는 그래프가 이미 보여 주는 내용이라 빼요.',
        ]),
  ];

  return (
    <HintPopover label="경제 이슈를 고른 기준" tone="info">
      <span className="block font-semibold">이렇게 골랐어요</span>
      {lines.map((line) => (
        <span key={line} className="mt-1.5 block">
          · {line}
        </span>
      ))}
    </HintPopover>
  );
}
