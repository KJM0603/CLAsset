interface DataSourceNoticeProps {
  className?: string;
}

const GDELT_URL = 'https://www.gdeltproject.org/';

const priceSources = [
  {
    label: '주식·ETF',
    text: '한국거래소(KRX) 시세를 오픈소스 FinanceDataReader로 받은 수정 종가예요. 액면분할은 반영하고 배당은 넣지 않았어요.',
  },
  { label: '채권', text: '한국거래소 KRX 국고채 총수익지수' },
  { label: '금 현물', text: '한국거래소 KRX 금시장 금 99.99% 1kg 종가' },
  { label: '현금', text: '한국은행 경제통계시스템(ECOS) 콜금리(1일물)' },
  {
    label: '종목 분류',
    text: '단일종목은 WICS 업종 분류, ETF는 네이버 금융 ETF 분류를 따랐어요.',
  },
];

/**
 * 화면에 쓴 데이터의 출처와 이용 조건. GDELT는 이용 조건으로 출처와 링크 표기를 요구해
 * 접힌 쪽이 아니라 늘 보이는 첫 줄에 둔다. 나머지 세부는 펼쳐서 본다.
 */
export default function DataSourceNotice({
  className = '',
}: DataSourceNoticeProps) {
  return (
    <aside
      aria-label="데이터 출처"
      className={`rounded-panel border border-border bg-surface-1 p-4 text-caption text-text-3 ${className}`}
    >
      <p>
        데이터 출처 · 한국거래소(KRX) · 한국은행 ECOS · 경제 이슈{' '}
        <a
          href={GDELT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline-offset-2 hover:underline"
        >
          The GDELT Project ↗
        </a>
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer font-semibold text-text-2">
          출처와 이용 조건 자세히 보기
        </summary>
        <dl className="mt-3 space-y-1.5">
          {priceSources.map((source) => (
            <div key={source.label} className="flex gap-2">
              <dt className="w-18 shrink-0 font-semibold text-text-2">
                {source.label}
              </dt>
              <dd>{source.text}</dd>
            </div>
          ))}
          <div className="flex gap-2">
            <dt className="w-18 shrink-0 font-semibold text-text-2">
              경제 이슈
            </dt>
            <dd>
              The GDELT Project의 전 세계 뉴스 색인에서 기사를 찾았어요. GDELT
              자료는 출처와 링크를 밝히는 조건으로 누구나 무료로 쓸 수 있어요.
            </dd>
          </div>
        </dl>
        <p className="mt-3 border-t border-border pt-3">
          기사의 저작권은 각 언론사에 있어요. 클라셋은 기사 본문을 옮겨 싣지
          않고 원문 링크만 달아요. 확인된 사실 문장은 AI(OpenAI GPT 모델)가
          원문을 읽고 한국어로 정리한 것이라, 정확한 내용은 원문에서 확인해
          주세요.
        </p>
        <p className="mt-2">
          모두 과거 자료이며 실시간 시세나 투자 권유가 아니에요.
        </p>
      </details>
    </aside>
  );
}
