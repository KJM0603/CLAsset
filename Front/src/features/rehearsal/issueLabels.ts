import type { AssetGroup, EconomicIssue, IntervalType } from './types';

/** 결과 화면의 주요 변동 구간 유형. 구간 카드·경제 이슈·결과 해석이 같은 이름을 쓴다. */
export const intervalTypeNames: Record<IntervalType, string> = {
  MDD: '최대 낙폭',
  DOWN20: '20거래일 최대 하락',
  UP20: '20거래일 최대 상승',
};

/** API 명세 v8 9.2. 모르는 코드는 오류로 처리하지 않고 코드 문자열을 그대로 보인다. */
const eventTypeNames: Record<string, string> = {
  MONETARY_POLICY: '통화정책',
  FINANCIAL_MARKET_ACTION: '금융시장 공식 행위',
  MARKET_REGULATION: '시장 규제',
  FISCAL_POLICY: '재정정책',
  TRADE_POLICY: '무역정책',
  CORPORATE_GOVERNANCE: '기업 지배구조',
  MACRO_RELEASE: '거시지표 발표',
  MARKET_STRESS: '시장 스트레스',
  MARKET_CATALYST: '시장 촉매 사건',
  ECONOMIC_EPISODE: '경제 진행 사건',
};

const eventScopeNames: Record<string, string> = {
  DAILY: '하루 사건',
  MULTI_DAY: '여러 날 진행',
  STRUCTURAL: '구조적 변화',
};

const macroVariableNames: Record<string, string> = {
  FISCAL_POLICY: '재정정책',
  INTEREST_RATE: '금리',
  INFLATION: '물가',
  FX: '환율',
  TRADE: '무역',
  SUPPLY_CHAIN: '공급망',
  ENERGY: '에너지',
  RISK_OFF: '위험 회피',
  CREDIT_RISK: '신용 위험',
  HEALTH_ACTIVITY: '보건·활동',
  EMPLOYMENT: '고용',
  FINANCIAL_STABILITY: '금융 안정',
  INDUSTRIAL_PRODUCTION: '산업생산',
  RISK_APPETITE: '위험 선호',
  CORPORATE_GOVERNANCE: '기업 지배구조',
};

export const assetGroupNames: Record<AssetGroup, string> = {
  STOCK: '주식',
  BOND: '채권',
  GOLD: '금',
  CASH: '현금',
};

export function eventTypeName(code: string) {
  return eventTypeNames[code] ?? code;
}

export function eventScopeName(code: string) {
  return eventScopeNames[code] ?? code;
}

export function macroVariableName(code: string) {
  return macroVariableNames[code] ?? code;
}

export function assetGroupName(code: string) {
  return (assetGroupNames as Record<string, string>)[code] ?? code;
}

export function sourceLinkLabel(code: string) {
  if (code === 'OFFICIAL') return '공식 원문';
  if (code === 'RESEARCH') return '연구 원문';
  return '보도 원문';
}

export function eventPeriod(
  issue: Pick<EconomicIssue, 'eventStartDate' | 'eventEndDate'>,
) {
  return issue.eventEndDate === issue.eventStartDate
    ? issue.eventStartDate
    : `${issue.eventStartDate} ~ ${issue.eventEndDate}`;
}
