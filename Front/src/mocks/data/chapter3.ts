import type {
  Chapter3BacktestResponse,
  Chapter3ScenarioResponse,
} from '@/features/learning/types';
import type { AssetResponse, AssetType } from '@/features/rehearsal/types';

/** 서버의 chapter3-scenarios.json을 그대로 옮긴 fixture. 값이 바뀌면 함께 맞춘다. */
export const mockChapter3Scenario: Chapter3ScenarioResponse = {
  scenarioId: 'SCENARIO_01',
  title: '코로나 시대, 네 번의 선택',
  decisionDate: '2020-02-18',
  decisionPoint: 'MARKET_CLOSE',
  decisionPointLabel: '2020년 2월 18일 장 마감',
  investmentPeriod: { startDate: '2020-02-19', endDate: '2020-03-23' },
  totalAmount: 10_000_000,
  currency: 'KRW',
  concepts: ['주식 변동성', 'ETF와 단일종목', '분산', '최대 낙폭'],
  introduction:
    '중국에서 시작된 감염병이 여러 나라로 퍼지고 있습니다. 일부 공장의 생산이 중단되고 여행과 물류에도 차질이 생기기 시작했습니다. 기업의 생산과 판매가 영향을 받을 수 있다는 우려가 커지면서 주식시장의 가격 변동도 확대되고 있습니다.',
  economicIssues: [
    {
      title: '국제적 감염병 비상사태 선언',
      description:
        'WHO는 2020년 1월 30일 신종 코로나바이러스 확산을 국제적 공중보건 비상사태로 선언했습니다. 중국 밖에서도 감염 사례가 확인되고 각국이 방역 대응을 강화하기 시작했습니다.',
    },
    {
      title: '생산과 물류 차질',
      description:
        '중국 내 생산시설의 가동 중단과 이동 제한이 이어지면서 부품 조달, 상품 생산, 국제 물류에 대한 우려가 커졌습니다.',
    },
    {
      title: '국내 감염 사례 증가',
      description:
        '국내에서도 감염 사례가 확인되고 방역 대응이 강화됐습니다. 소비와 대면 활동에 영향을 줄 수 있다는 우려가 시장에 나타나기 시작했습니다.',
    },
  ],
  marketConditions: [
    '중국의 생산·물류 차질 확대',
    '기업실적과 수출에 대한 우려 증가',
    '국내외 감염 사례 증가',
    '주식시장 가격 변동 확대',
  ],
  investmentPolicy: {
    investmentMethod: 'LUMP_SUM',
    investmentMethodLabel: '시작일 일시 투자',
    holdingMethod: 'BUY_AND_HOLD',
    holdingMethodLabel: '매수 후 보유',
    rebalancing: false,
    allowedAssetTypes: ['ETF', 'STOCK', 'BOND', 'GOLD', 'CASH'],
  },
  allocationRules: {
    amountUnit: 10_000,
    minimumSecurityAmount: 10_000,
    maximumSecurityCount: null,
    duplicateCodeAllowed: false,
    zeroAmountSecurityIncluded: false,
    requiredTotalAmount: 10_000_000,
  },
};

/** 시나리오 전체 기간에 계산 가능한 종목. 서버가 기간을 적용한 결과를 흉내 낸다. */
export const mockChapter3Assets: Record<AssetType, AssetResponse[]> = {
  ETF: [
    {
      code: '069500',
      name: 'KODEX 200',
      category: '국내 시장지수',
      industry: null,
    },
    {
      code: '102110',
      name: 'TIGER 200',
      category: '국내 시장지수',
      industry: null,
    },
  ],
  STOCK: [
    {
      code: '005930',
      name: '삼성전자',
      category: 'IT',
      industry: '반도체와반도체장비',
    },
    {
      code: '001200',
      name: '유진투자증권',
      category: '금융',
      industry: '증권',
    },
  ],
};

/** 5.6 응답 예시를 그대로 옮긴 fixture. 목 핸들러와 테스트가 함께 쓴다. */
export const mockChapter3Backtest: Chapter3BacktestResponse = {
  scenario: {
    scenarioId: 'SCENARIO_01',
    title: mockChapter3Scenario.title,
    decisionDate: '2020-02-18',
    decisionPointLabel: '2020년 2월 18일 장 마감',
    startDate: '2020-02-19',
    endDate: '2020-03-23',
    totalAmount: 10_000_000,
    currency: 'KRW',
  },
  allocation: {
    assets: [
      { type: 'ETF', code: '069500', name: 'KODEX 200', amount: 2_000_000 },
      {
        type: 'STOCK',
        code: '001200',
        name: '유진투자증권',
        amount: 1_000_000,
      },
      { type: 'BOND', amount: 4_000_000 },
      { type: 'GOLD', amount: 1_000_000 },
      { type: 'CASH', amount: 2_000_000 },
    ],
    assetClassAllocations: [
      { type: 'STOCK', amount: 3_000_000, ratio: 0.3 },
      { type: 'BOND', amount: 4_000_000, ratio: 0.4 },
      { type: 'GOLD', amount: 1_000_000, ratio: 0.1 },
      { type: 'CASH', amount: 2_000_000, ratio: 0.2 },
    ],
  },
  result: {
    actualStartDate: '2020-02-19',
    actualEndDate: '2020-03-23',
    finalValue: 8_950_000,
    returnRate: -0.105,
    maxDrawdown: -0.124,
    endAssetRatios: [
      { type: 'STOCK', ratio: 0.25 },
      { type: 'BOND', ratio: 0.43 },
      { type: 'GOLD', ratio: 0.1 },
      { type: 'CASH', ratio: 0.22 },
    ],
    versions: {
      financialDataVersion: 'fin-2026.09.15-1',
      calculationPolicyVersion: 'calc-policy-v1.1',
    },
  },
  graph: {
    currency: 'KRW',
    actualStartDate: '2020-02-19',
    actualEndDate: '2020-03-23',
    points: [
      { date: '2020-02-19', value: 10_000_000 },
      { date: '2020-03-09', value: 9_700_000 },
      { date: '2020-03-23', value: 8_950_000 },
    ],
  },
  comparisons: [
    {
      comparisonType: 'CONSERVATIVE',
      name: '안정추구형',
      assetClassAllocations: [
        { type: 'STOCK', amount: 1_000_000, ratio: 0.1 },
        { type: 'BOND', amount: 5_000_000, ratio: 0.5 },
        { type: 'GOLD', amount: 1_000_000, ratio: 0.1 },
        { type: 'CASH', amount: 3_000_000, ratio: 0.3 },
      ],
      result: {
        finalValue: 9_750_000,
        returnRate: -0.025,
        maxDrawdown: -0.045,
      },
    },
    {
      comparisonType: 'MODERATE',
      name: '위험중립형',
      assetClassAllocations: [
        { type: 'STOCK', amount: 3_000_000, ratio: 0.3 },
        { type: 'BOND', amount: 4_000_000, ratio: 0.4 },
        { type: 'GOLD', amount: 1_000_000, ratio: 0.1 },
        { type: 'CASH', amount: 2_000_000, ratio: 0.2 },
      ],
      result: { finalValue: 9_420_000, returnRate: -0.058, maxDrawdown: -0.08 },
    },
    {
      comparisonType: 'GROWTH',
      name: '적극투자형',
      assetClassAllocations: [
        { type: 'STOCK', amount: 5_000_000, ratio: 0.5 },
        { type: 'BOND', amount: 3_000_000, ratio: 0.3 },
        { type: 'GOLD', amount: 1_000_000, ratio: 0.1 },
        { type: 'CASH', amount: 1_000_000, ratio: 0.1 },
      ],
      result: { finalValue: 9_080_000, returnRate: -0.092, maxDrawdown: -0.12 },
    },
    {
      comparisonType: 'AGGRESSIVE',
      name: '공격투자형',
      assetClassAllocations: [
        { type: 'STOCK', amount: 7_000_000, ratio: 0.7 },
        { type: 'BOND', amount: 2_000_000, ratio: 0.2 },
        { type: 'GOLD', amount: 500_000, ratio: 0.05 },
        { type: 'CASH', amount: 500_000, ratio: 0.05 },
      ],
      result: { finalValue: 8_620_000, returnRate: -0.138, maxDrawdown: -0.18 },
    },
  ],
};
