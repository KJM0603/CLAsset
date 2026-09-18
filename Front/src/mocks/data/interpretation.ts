import type {
  Concept,
  InterpretationExplanation,
  InterpretationFact,
  InterpretationQuestion,
  InterpretationScope,
  Misconception,
  ResultInterpretationResponse,
} from '@/features/interpretation/types';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import type {
  AssetGroup,
  ExecutionResultResponse,
} from '@/features/rehearsal/types';

/** 백엔드 `data/interpretation/concept-catalog.json`(concept-catalog.v1)의 문장을 그대로 옮겼다. */
export const mockConcepts: Concept[] = [
  {
    id: 'C.RETURN_VS_MDD',
    title: '수익률과 최대 낙폭은 함께 읽어요',
    body: '누적 수익률은 시작과 끝의 변화만 보여줘요. 그 사이에 얼마나 크게 떨어졌는지는 최대 낙폭을 함께 봐야 알 수 있어요.',
    easierBody:
      '마지막에 얼마가 되었는지와, 가는 길에 얼마나 떨어졌었는지는 다른 이야기예요. 두 숫자를 같이 봐야 전체 모습이 보여요.',
    limit:
      '두 숫자 모두 지난 기간에 관측된 값이라 다음 기간의 결과를 알려주지는 않아요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B07',
      pageId: 'C1-31',
      label: 'Chapter 1 · 수익률과 최대 낙폭 함께 읽기',
    },
    misconceptionIds: ['M.SMALL_MDD_LOW_VOLATILITY'],
  },
  {
    id: 'C.MDD_DEFINITION',
    title: '최대 낙폭은 이전 최고점에서 가장 크게 떨어진 폭이에요',
    body: '최대 낙폭은 기간 중 이전 최고점에서 이후 가장 크게 떨어진 비율이에요. 떨어진 뒤 다시 최고점으로 돌아가려면 떨어진 비율보다 더 큰 상승이 필요해요.',
    easierBody:
      '가장 높았던 때와 그 뒤 가장 낮았던 때를 비교한 값이에요. 크게 떨어진 뒤 제자리로 돌아오려면 떨어진 만큼보다 더 많이 올라야 해요.',
    limit:
      '최대 낙폭은 지난 기간에 관측된 값이며 앞으로의 손실 한도를 뜻하지 않아요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B07',
      pageId: 'C1-30',
      label: 'Chapter 1 · 최대 낙폭',
    },
    misconceptionIds: ['M.SMALL_MDD_LOW_VOLATILITY'],
  },
  {
    id: 'C.PATH_DEPENDENCE',
    title: '같은 마지막 금액도 지나온 길은 달라요',
    body: '마지막 수익률이 좋아도 중간에 큰 하락을 겪었을 수 있어요. 최종 금액만으로는 그 과정에서 겪은 손실을 알 수 없어요.',
    easierBody:
      '도착한 곳이 같아도 가는 길이 평탄했는지, 중간에 크게 떨어졌는지는 다를 수 있어요.',
    limit:
      '이번 기간의 경로는 한 번의 관측이라 다른 기간에도 같은 모양이 나온다는 뜻은 아니에요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B07',
      pageId: 'C1-29',
      label: 'Chapter 1 · 지나온 길',
    },
    misconceptionIds: ['M.HINDSIGHT_BEST_ALLOCATION'],
  },
  {
    id: 'C.CONTRIBUTION',
    title: '기여도는 비중과 움직임이 함께 만들어요',
    body: '한 자산의 기여도는 그 자산의 비중과 그 자산이 움직인 폭을 곱한 값이에요. 비중이 작으면 크게 움직여도 전체에 주는 영향이 작고, 비중이 크면 작은 움직임도 크게 반영돼요.',
    easierBody:
      '많이 담은 자산이 조금 움직이는 것이, 조금 담은 자산이 많이 움직이는 것보다 전체에 더 크게 반영될 수 있어요.',
    limit:
      '기여도는 계산으로 확인한 값이에요. 그 자산이 왜 그렇게 움직였는지는 알려주지 않아요.',
    learningRef: {
      chapterId: 2,
      bundleId: null,
      pageId: null,
      label: 'Chapter 2 · 비중과 움직임',
    },
    misconceptionIds: [],
  },
  {
    id: 'C.WEIGHT_AMPLIFIES',
    title: '비중이 큰 자산의 움직임이 전체를 좌우해요',
    body: '한 자산에 많이 담으면 그 자산의 결과가 전체 결과를 크게 좌우할 수 있어요. 오를 때도 내릴 때도 같은 이유로 크게 반영돼요.',
    easierBody:
      '바구니에 한 가지를 많이 담으면, 그 한 가지가 어떻게 되느냐가 바구니 전체를 결정하게 돼요.',
    limit: '이 결과만으로 그 비중이 좋았다거나 나빴다고 판단할 수는 없어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B06',
      pageId: 'C1-24',
      label: 'Chapter 1 · 집중과 분산',
    },
    misconceptionIds: ['M.HINDSIGHT_BEST_ALLOCATION'],
  },
  {
    id: 'C.DIVERSIFICATION_OFFSET',
    title: '다른 자산이 버티면 전체 하락이 줄 수 있어요',
    body: '한 자산이 떨어질 때 다른 자산이 덜 떨어지거나 올랐다면 전체 하락 폭이 줄어들 수 있어요. 분산은 수익 보장이 아니라 한 위험에 대한 의존을 줄이는 방법이에요.',
    easierBody:
      '여러 곳에 나눠 담으면, 한 곳이 나빠도 다른 곳이 버텨 줄 때 전체가 덜 떨어질 수 있어요.',
    limit: '이번 구간에서 버틴 자산이 다음 하락에서도 버틴다는 보장은 없어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B06',
      pageId: 'C1-24',
      label: 'Chapter 1 · 집중과 분산',
    },
    misconceptionIds: ['M.ONE_PERIOD_GENERALIZES'],
  },
  {
    id: 'C.CORRELATION_UNSTABLE',
    title: '자산의 관계는 항상 같지 않아요',
    body: '평소 서로 다르게 움직이던 자산도 어떤 시기에는 함께 떨어질 수 있어요. 금리, 물가, 시장 불안의 원인에 따라 자산 사이의 관계가 달라질 수 있어요.',
    easierBody:
      '보통은 한쪽이 떨어질 때 다른 쪽이 버텨 주기도 하지만, 어떤 때에는 둘 다 같이 떨어지기도 해요.',
    limit:
      '이 구간에서 함께 움직였다는 것은 관측된 결과일 뿐, 늘 그렇다는 뜻은 아니에요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B06',
      pageId: 'C1-26',
      label: 'Chapter 1 · 자산의 관계',
    },
    misconceptionIds: ['M.ONE_PERIOD_GENERALIZES'],
  },
  {
    id: 'C.STOCK_ROLE',
    title: '주식 가격에는 기업 성과와 기대가 반영돼요',
    body: '주식 가격에는 기업의 성과와 미래에 대한 기대가 함께 반영돼요. 실적, 경쟁, 비용, 기대의 변화가 함께 작용할 수 있어서 한 가지 요인만으로 방향을 정할 수는 없어요.',
    easierBody:
      '주식 값은 회사가 앞으로 얼마나 잘할지에 대한 사람들의 기대에 따라 오르내릴 수 있어요.',
    limit:
      '어떤 요인이 이번 움직임에 얼마나 작용했는지는 이 결과만으로 확인할 수 없어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-10',
      label: 'Chapter 1 · 주식',
    },
    misconceptionIds: ['M.RATE_UP_STOCKS_FALL'],
  },
  {
    id: 'C.RATE_BOND_PRICE',
    title: '시장금리와 기존 채권 가격은 대체로 반대로 움직여요',
    body: '다른 조건이 같다면 시장금리가 오를 때 기존 고정금리 채권의 가격은 내려가는 방향으로 작용할 수 있어요. 실제 가격은 만기, 신용위험, 유동성, 기대 등에도 영향을 받아요.',
    easierBody:
      '새로 나오는 채권의 이자가 높아지면, 이자가 낮은 예전 채권은 인기가 줄어 값이 내려갈 수 있어요.',
    limit:
      '이 구간에서 채권이 떨어진 이유가 금리 때문이라고 이 결과만으로 확인할 수는 없어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B02',
      pageId: 'C1-07',
      label: 'Chapter 1 · 금리와 채권',
    },
    misconceptionIds: ['M.BOND_SAFE_PRINCIPAL'],
  },
  {
    id: 'C.GOLD_ROLE',
    title: '금은 이자 대신 시장가격으로 결과가 정해져요',
    body: '금은 이자나 배당 없이 시장가격의 변화로 결과가 정해져요. 원화 금 가격에는 국제 금 가격, 원달러 환율, 수요와 공급이 함께 영향을 줄 수 있어요.',
    easierBody:
      '금은 이자가 없어서 금값이 오르거나 내리는 것만으로 결과가 정해져요. 달러 환율도 원화로 본 금값에 영향을 줄 수 있어요.',
    limit:
      '불확실성이 커졌다고 금이 반드시 오르는 것은 아니에요. 다른 요인이 반대로 작용할 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-12',
      label: 'Chapter 1 · 금',
    },
    misconceptionIds: ['M.GOLD_ALWAYS_UP_IN_CRISIS'],
  },
  {
    id: 'C.CASH_ROLE',
    title: '현금은 가격 움직임이 작지만 구매력 위험이 있어요',
    body: '현금은 바로 쓰기 쉽고 가격이 크게 움직이지 않지만, 물가가 오르면 같은 돈으로 살 수 있는 양이 줄어들 수 있어요. 다른 자산이 크게 오를 때는 상대적으로 덜 늘어나는 대가도 있어요.',
    easierBody:
      '현금은 잘 줄지 않지만, 물건값이 오르면 같은 돈으로 살 수 있는 것이 줄어들 수 있어요.',
    limit:
      '현금의 결과는 이 기간의 금리 수준을 따른 것이라 다른 기간에는 달라질 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-13',
      label: 'Chapter 1 · 현금',
    },
    misconceptionIds: ['M.CASH_NO_LOSS'],
  },
  {
    id: 'C.INFLATION_PURCHASING_POWER',
    title: '물가가 오르면 구매력이 줄 수 있어요',
    body: '물가가 계속 오르면 가진 돈이 같은 속도로 늘지 않는 한 구매력이 줄어들 수 있어요. 물가 변화는 금리 기대를 거쳐 채권이나 금에도 영향을 줄 수 있어요.',
    easierBody:
      '물건값이 오르면 같은 돈으로 살 수 있는 것이 줄어들어요. 그래서 돈이 늘어난 비율과 물건값이 오른 비율을 같이 봐야 해요.',
    limit: '물가와 자산 가격의 관계는 시기마다 다르게 나타날 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B01',
      pageId: 'C1-02',
      label: 'Chapter 1 · 물가와 구매력',
    },
    misconceptionIds: ['M.CASH_NO_LOSS'],
  },
  {
    id: 'C.BUY_AND_HOLD_DRIFT',
    title: '비중을 다시 맞추지 않으면 비중이 저절로 바뀌어요',
    body: '이 리허설은 처음 나눈 대로 사서 끝까지 두는 방식이라, 많이 오른 자산의 비중은 커지고 덜 오른 자산의 비중은 작아져요. 그래서 끝 비중은 처음 정한 비중과 달라질 수 있어요.',
    easierBody:
      '처음에 반반으로 나눠도, 한쪽이 더 많이 오르면 나중에는 그쪽이 더 큰 몫을 차지하게 돼요.',
    limit:
      '비중이 바뀐 것은 가격 변화의 결과예요. 중간에 비중을 다시 맞췄다면 결과가 달라질 수 있어요.',
    learningRef: null,
    misconceptionIds: [],
  },
  {
    id: 'C.DATE_OVERLAP_NOT_CAUSE',
    title: '날짜가 겹친 사건은 원인으로 확인된 것이 아니에요',
    body: '경제 이슈는 이 구간과 날짜가 겹쳐서 함께 보여줘요. 같은 기간에 있었던 일이지만 그 사건이 가격 변화를 만들었다고 확인된 것은 아니에요. 당시 영향 가능 경로와 다른 요인을 함께 살펴봐야 해요.',
    easierBody:
      '같은 시기에 일어난 일이라고 해서 그 일 때문에 값이 움직였다고 말할 수는 없어요.',
    limit:
      '이슈 자료는 일부 기간만 제공되며 그 기간의 모든 사건을 담고 있지 않아요.',
    learningRef: null,
    misconceptionIds: ['M.EVENT_CAUSED_MOVE'],
  },
];

export const mockMisconceptions: Misconception[] = [
  {
    id: 'M.SMALL_MDD_LOW_VOLATILITY',
    claim: '최대 낙폭이 작았으니 오르내림이 적은 전략이다',
    correction:
      '최대 낙폭은 이전 최고점에서 가장 크게 떨어진 폭 하나만 보여줘요. 기간 중 얼마나 자주, 얼마나 크게 오르내렸는지는 따로 계산해야 알 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B07',
      pageId: 'C1-30',
      label: 'Chapter 1 · 최대 낙폭',
    },
  },
  {
    id: 'M.EVENT_CAUSED_MOVE',
    claim: '이 사건 때문에 가격이 움직였다',
    correction:
      '같은 기간에 있었던 사건이라는 것만 확인할 수 있어요. 가격 변화에는 여러 요인이 함께 작용할 수 있어서 한 사건을 원인으로 단정할 수 없어요.',
    learningRef: null,
  },
  {
    id: 'M.RATE_UP_STOCKS_FALL',
    claim: '금리가 오르면 주식은 반드시 내린다',
    correction:
      '금리 상승은 주식 가격에 하락 압력을 줄 수 있지만, 기업 실적과 이미 반영된 기대 같은 다른 요인도 함께 작용해요. 반드시 내린다고 단정할 수는 없어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-10',
      label: 'Chapter 1 · 주식',
    },
  },
  {
    id: 'M.GOLD_ALWAYS_UP_IN_CRISIS',
    claim: '금은 위기 때 반드시 오른다',
    correction:
      '불확실성이 커져도 달러, 금리, 유동성 수요 같은 요인이 반대로 작용하면 금도 함께 떨어질 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-12',
      label: 'Chapter 1 · 금',
    },
  },
  {
    id: 'M.CASH_NO_LOSS',
    claim: '현금은 손실이 없다',
    correction:
      '잔액이 줄지 않아도 물가가 오르면 같은 돈으로 살 수 있는 양은 줄어들 수 있어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B03',
      pageId: 'C1-13',
      label: 'Chapter 1 · 현금',
    },
  },
  {
    id: 'M.BOND_SAFE_PRINCIPAL',
    claim: '채권은 원금이 보장된다',
    correction:
      '채권에도 가격 변동과 원금·이자를 돌려받지 못할 위험이 있어요. 여러 채권을 담는 상품은 시장가격이 계속 바뀌어요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B02',
      pageId: 'C1-08',
      label: 'Chapter 1 · 채권의 위험',
    },
  },
  {
    id: 'M.HINDSIGHT_BEST_ALLOCATION',
    claim: '수익률이 가장 높았던 배분이 정답이었다',
    correction:
      '결과를 알고 난 뒤의 비교예요. 당시에는 어느 배분이 이렇게 될지 알 수 없었고, 많이 오른 배분은 중간에 크게 떨어진 배분이기도 한 경우가 많아요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B07',
      pageId: 'C1-29',
      label: 'Chapter 1 · 지나온 길',
    },
  },
  {
    id: 'M.ONE_PERIOD_GENERALIZES',
    claim: '이 구간에서 버틴 자산은 다음에도 버틴다',
    correction:
      '이 구간에서 관측된 결과예요. 자산의 관계는 시기마다 달라질 수 있어서 다음 하락에서도 같은 자산이 버틴다는 뜻은 아니에요.',
    learningRef: {
      chapterId: 1,
      bundleId: 'C1-B06',
      pageId: 'C1-26',
      label: 'Chapter 1 · 자산의 관계',
    },
  },
];

export const mockEventConceptLinks: Record<string, string[]> = {
  '*': ['C.DATE_OVERLAP_NOT_CAUSE'],
  INTEREST_RATE: ['C.RATE_BOND_PRICE', 'C.STOCK_ROLE'],
  INFLATION: ['C.INFLATION_PURCHASING_POWER'],
  FX: ['C.GOLD_ROLE'],
  RISK_OFF: ['C.CORRELATION_UNSTABLE'],
  RISK_APPETITE: ['C.CORRELATION_UNSTABLE'],
  FINANCIAL_STABILITY: ['C.CORRELATION_UNSTABLE'],
  CREDIT_RISK: ['C.CORRELATION_UNSTABLE'],
};

const CAUSE_LIMIT =
  '기여도는 계산으로 확인한 값이에요. 왜 그렇게 움직였는지는 이 결과만으로 알 수 없어요.';
const OVERVIEW_LIMITS = [
  '과거 결과는 미래를 예측하거나 보장하지 않아요.',
  CAUSE_LIMIT,
];
const INTERVAL_LIMITS = [
  '이 구간에서 관측된 결과예요. 다음 하락에서도 같은 자산이 버틴다는 뜻은 아니에요.',
  CAUSE_LIMIT,
];
const ASSET_ORDER: AssetGroup[] = ['STOCK', 'BOND', 'GOLD', 'CASH'];
/** 백엔드 FactBuilder.EPS. 무시해도 될 만큼 작은 기여·수익률이다. */
const EPS = 0.001;
const MAX_CONCEPTS = 3;
const MAX_MISCONCEPTIONS = 2;

interface AssetValues {
  startWeight: number;
  endWeight?: number;
  returnRate: number;
  contribution: number;
}

const round8 = (value: number) => Math.round(value * 1e8) / 1e8;

function preferred(conceptIds: string[], order: string[]) {
  const first = order.filter((id) => conceptIds.includes(id));
  return [...first, ...conceptIds.filter((id) => !first.includes(id))];
}

/** 백엔드 QuestionFactory와 같은 성찰 질문과 선택지를 만든다. */
function reflectionQuestion(
  overview: boolean,
  conceptIds: string[],
): InterpretationQuestion {
  return {
    id: 'Q.EXPECTATION',
    text: overview
      ? '이 전략의 전체 결과는 예상했던 것과 비슷했나요?'
      : '이 구간의 결과는 예상했던 것과 비슷했나요?',
    choices: [
      {
        id: 'EXPECTED',
        label: '예상했던 결과예요',
        followUpConceptIds: conceptIds,
        easier: false,
      },
      {
        id: 'BIGGER_THAN_EXPECTED',
        label: '예상보다 움직임이 컸어요',
        followUpConceptIds: preferred(conceptIds, [
          'C.WEIGHT_AMPLIFIES',
          'C.MDD_DEFINITION',
          'C.PATH_DEPENDENCE',
        ]),
        easier: false,
      },
      {
        id: 'UNEXPECTED',
        label: '예상과 달랐어요',
        followUpConceptIds: preferred(conceptIds, [
          'C.DIVERSIFICATION_OFFSET',
          'C.CORRELATION_UNSTABLE',
          'C.RATE_BOND_PRICE',
          'C.GOLD_ROLE',
        ]),
        easier: false,
      },
      {
        id: 'DONT_KNOW',
        label: '잘 모르겠어요',
        followUpConceptIds: conceptIds.slice(0, 1),
        easier: true,
      },
      {
        id: 'EXPLAIN_FIRST',
        label: '설명 먼저 볼게요',
        followUpConceptIds: conceptIds,
        easier: false,
      },
    ],
  };
}

function fact(
  id: string,
  kind: InterpretationFact['kind'],
  asset: AssetGroup | null,
  value: number,
  unit: InterpretationFact['unit'],
  text: string,
): InterpretationFact {
  return { id, kind, asset, value, unit, text };
}

function topAsset(assets: Array<[AssetGroup, AssetValues]>, positive: boolean) {
  const candidates = assets.filter(([, asset]) =>
    positive ? asset.contribution >= EPS : asset.contribution <= -EPS,
  );
  candidates.sort(([, a], [, b]) =>
    positive
      ? b.contribution - a.contribution
      : a.contribution - b.contribution,
  );
  return candidates[0];
}

/** 백엔드 FactBuilder와 같은 사실 ID·문장을 만든다. */
function scopeFacts(
  scopeId: string,
  scopeReturn: number,
  maxDrawdown: number | null,
  assets: Array<[AssetGroup, AssetValues]>,
) {
  const overview = scopeId === 'P';
  const facts = [
    fact(
      `${scopeId}.RETURN`,
      'PORTFOLIO_RETURN',
      null,
      scopeReturn,
      'RATE',
      overview
        ? `전체 기간 수익률은 {{${scopeId}.RETURN}}예요.`
        : `이 구간의 포트폴리오 수익률은 {{${scopeId}.RETURN}}예요.`,
    ),
  ];
  if (maxDrawdown !== null) {
    facts.push(
      fact(
        `${scopeId}.MDD`,
        'MAX_DRAWDOWN',
        null,
        maxDrawdown,
        'RATE',
        `기간 중 최대 낙폭은 {{${scopeId}.MDD}}예요.`,
      ),
    );
  }
  const subject = overview ? '전체 수익률' : '이 구간 수익률';
  const tops = [
    ['TOP_POS', 'TOP_POSITIVE', topAsset(assets, true), '끌어올린'],
    ['TOP_NEG', 'TOP_NEGATIVE', topAsset(assets, false), '끌어내린'],
  ] as const;
  for (const [suffix, kind, top, verb] of tops) {
    if (!top) continue;
    const id = `${scopeId}.${suffix}`;
    facts.push(
      fact(
        id,
        kind,
        top[0],
        top[1].contribution,
        'RATE_POINT',
        `${subject}을 가장 크게 ${verb} 자산은 ${assetGroupNames[top[0]]}이에요({{${id}}}).`,
      ),
    );
  }
  for (const [type, asset] of assets) {
    const name = assetGroupNames[type];
    const prefix = `${scopeId}.ASSET.${type}`;
    facts.push(
      fact(
        `${prefix}.START_WEIGHT`,
        'ASSET_START_WEIGHT',
        type,
        asset.startWeight,
        'WEIGHT',
        overview
          ? `${name}의 시작 비중은 {{${prefix}.START_WEIGHT}}였어요.`
          : `구간 시작 때 ${name}의 비중은 {{${prefix}.START_WEIGHT}}였어요.`,
      ),
    );
    if (asset.endWeight !== undefined) {
      facts.push(
        fact(
          `${prefix}.END_WEIGHT`,
          'ASSET_END_WEIGHT',
          type,
          asset.endWeight,
          'WEIGHT',
          `${name}의 마지막 비중은 {{${prefix}.END_WEIGHT}}였어요.`,
        ),
      );
    }
    facts.push(
      fact(
        `${prefix}.RETURN`,
        'ASSET_RETURN',
        type,
        asset.returnRate,
        'RATE',
        overview
          ? `${name} 자체의 수익률은 {{${prefix}.RETURN}}였어요.`
          : `이 구간 ${name} 자체의 수익률은 {{${prefix}.RETURN}}였어요.`,
      ),
      fact(
        `${prefix}.CONTRIB`,
        'ASSET_CONTRIBUTION',
        type,
        asset.contribution,
        'RATE_POINT',
        overview
          ? `${name}의 기여도는 {{${prefix}.CONTRIB}}예요.`
          : `이 구간 ${name}의 기여도는 {{${prefix}.CONTRIB}}예요.`,
      ),
    );
  }
  return facts;
}

/** 규칙이 고른 개념·오해를 우선순위대로 모으고 상한을 지킨다(백엔드 ConceptRuleEngine.Picks). */
function picker() {
  const explanations: InterpretationExplanation[] = [];
  const misconceptionIds: string[] = [];
  return {
    explanations,
    misconceptionIds,
    concept(ruleId: string, conceptId: string, reasonFactIds: string[]) {
      if (
        explanations.length >= MAX_CONCEPTS ||
        explanations.some((item) => item.conceptId === conceptId)
      ) {
        return false;
      }
      explanations.push({ ruleId, conceptId, reasonFactIds });
      return true;
    },
    misconception(id: string) {
      if (
        misconceptionIds.length < MAX_MISCONCEPTIONS &&
        !misconceptionIds.includes(id)
      ) {
        misconceptionIds.push(id);
      }
    },
  };
}

function topFactIds(facts: InterpretationFact[], scopeId: string) {
  return [`${scopeId}.TOP_POS`, `${scopeId}.TOP_NEG`].filter((id) =>
    facts.some((item) => item.id === id),
  );
}

function scope(
  scopeId: string,
  intervalId: number | null,
  base: Pick<InterpretationScope, 'types' | 'startDate' | 'endDate'>,
  facts: InterpretationFact[],
  picks: ReturnType<typeof picker>,
): InterpretationScope {
  const overview = intervalId === null;
  return {
    scopeId,
    intervalId,
    ...base,
    keyFactId: `${scopeId}.RETURN`,
    facts,
    explanations: picks.explanations,
    misconceptionIds: picks.misconceptionIds,
    question: reflectionQuestion(
      overview,
      picks.explanations.map((item) => item.conceptId),
    ),
    limits: overview ? OVERVIEW_LIMITS : INTERVAL_LIMITS,
  };
}

/** 전체 기간 자산군 값. 사서 두는 방식이라 끝 비중 × (1 + 수익률) / 시작 비중 − 1이 자산군 수익률이다. */
function overviewAssets(execution: ExecutionResultResponse) {
  const { portfolio, result } = execution;
  const amountOf = (type: 'BOND' | 'GOLD' | 'CASH') =>
    portfolio.assets
      .filter((asset) => asset.type === type)
      .reduce((sum, asset) => sum + asset.amount, 0);
  const bond = amountOf('BOND');
  const gold = amountOf('GOLD');
  const cash = amountOf('CASH');
  const amounts: Record<AssetGroup, number> = {
    STOCK: portfolio.totalAmount - bond - gold - cash,
    BOND: bond,
    GOLD: gold,
    CASH: cash,
  };
  return ASSET_ORDER.flatMap((type): Array<[AssetGroup, AssetValues]> => {
    const startWeight = amounts[type] / portfolio.totalAmount;
    const endWeight =
      result.endAssetRatios.find((item) => item.type === type)?.ratio ?? 0;
    if (!(startWeight > 0)) return [];
    const returnRate = round8(
      (endWeight * (1 + result.returnRate)) / startWeight - 1,
    );
    return [
      [
        type,
        {
          startWeight: round8(startWeight),
          endWeight,
          returnRate,
          contribution: round8(startWeight * returnRate),
        },
      ],
    ];
  });
}

function overviewScope(execution: ExecutionResultResponse) {
  const { returnRate, maxDrawdown } = execution.result;
  const facts = scopeFacts(
    'P',
    returnRate,
    maxDrawdown,
    overviewAssets(execution),
  );
  const picks = picker();
  picks.concept('O1', 'C.RETURN_VS_MDD', ['P.RETURN', 'P.MDD']);
  if (returnRate > 0 && maxDrawdown <= -0.1) {
    picks.concept('O2', 'C.PATH_DEPENDENCE', ['P.RETURN', 'P.MDD']);
  }
  if (maxDrawdown > -0.05) picks.misconception('M.SMALL_MDD_LOW_VOLATILITY');
  const tops = topFactIds(facts, 'P');
  if (tops.length > 0) picks.concept('O5', 'C.CONTRIBUTION', tops);
  return scope(
    'P',
    null,
    {
      types: [],
      startDate: execution.result.actualStartDate,
      endDate: execution.result.actualEndDate,
    },
    facts,
    picks,
  );
}

/** 구간 규칙 가운데 목 화면에서 자주 보는 I1·I3·I5·I6·I9만 따른다. */
function intervalScope(
  interval: ExecutionResultResponse['intervals'][number],
  index: number,
) {
  const scopeId = `I${index + 1}`;
  const assets = ASSET_ORDER.flatMap(
    (type): Array<[AssetGroup, AssetValues]> => {
      const asset = interval.assets.find((item) => item.type === type);
      if (!asset || asset.returnRate === null) return [];
      return [
        [
          type,
          {
            startWeight: asset.ratio,
            returnRate: asset.returnRate,
            contribution: asset.contribution,
          },
        ],
      ];
    },
  );
  const facts = scopeFacts(scopeId, interval.returnRate, null, assets);
  const has = (id: string) => facts.some((item) => item.id === id);
  const picks = picker();
  const falling = interval.returnRate < 0;
  if (interval.types.includes('MDD')) {
    picks.concept('I1', 'C.MDD_DEFINITION', [`${scopeId}.RETURN`]);
  }
  if (
    falling &&
    has(`${scopeId}.TOP_POS`) &&
    picks.concept('I3', 'C.DIVERSIFICATION_OFFSET', [`${scopeId}.TOP_POS`])
  ) {
    picks.misconception('M.ONE_PERIOD_GENERALIZES');
  }
  const bond = assets.find(([type]) => type === 'BOND')?.[1];
  if (
    bond &&
    bond.returnRate <= -EPS &&
    picks.concept('I5', 'C.RATE_BOND_PRICE', [`${scopeId}.ASSET.BOND.RETURN`])
  ) {
    picks.misconception('M.BOND_SAFE_PRINCIPAL');
  }
  if (
    falling &&
    has(`${scopeId}.ASSET.GOLD.RETURN`) &&
    picks.concept('I6', 'C.GOLD_ROLE', [`${scopeId}.ASSET.GOLD.RETURN`])
  ) {
    picks.misconception('M.GOLD_ALWAYS_UP_IN_CRISIS');
  }
  if (picks.explanations.length === 0) {
    picks.concept('I9', 'C.CONTRIBUTION', [
      `${scopeId}.RETURN`,
      ...topFactIds(facts, scopeId),
    ]);
  }
  return scope(
    scopeId,
    interval.intervalId,
    {
      types: interval.types,
      startDate: interval.startDate,
      endDate: interval.endDate,
    },
    facts,
    picks,
  );
}

/**
 * 목 실행 결과로 결과 해석 묶음을 만든다. 구간 ID·수익률·자산 기여는 실행 결과와 같은 값을 쓰고,
 * 목 모드에서 튜터 패널을 보이도록 tutorAvailable을 켠다.
 */
export function mockInterpretationOf(
  execution: ExecutionResultResponse,
): ResultInterpretationResponse {
  return {
    portfolioId: execution.portfolioId,
    resultId: execution.resultId,
    ruleVersion: 'interp-rules.v1',
    catalogVersion: 'concept-catalog.v1',
    versions: execution.result.versions,
    overview: overviewScope(execution),
    intervals: execution.intervals.slice(0, 3).map(intervalScope),
    concepts: mockConcepts,
    misconceptions: mockMisconceptions,
    eventConceptLinks: mockEventConceptLinks,
    capabilities: { tutorAvailable: true },
  };
}
