import type {
  Chapter2AssetType,
  Chapter2Situation,
} from '@/features/learning/types';

/**
 * 개발 서버용 Chapter 2 개념 반응표. 백엔드의
 * Back/src/main/resources/data/learning/chapter2-concept.json 을 옮겨 둔 사본이며,
 * 문구와 숫자의 원본은 그 파일이다.
 */
export const mockChapter2ModelVersion = 'chapter2-concept.v3';

export interface MockChapter2Reaction {
  type: Chapter2AssetType;
  returnRate: number;
  maxDrawdown: number;
  chainId: number;
  chain: string;
}

export interface MockChapter2Situation extends Chapter2Situation {
  assets: MockChapter2Reaction[];
}

export const mockChapter2Situations: MockChapter2Situation[] = [
  {
    stage: 1,
    code: 'RATE_UP',
    title: '금리가 오른 시장',
    conditions: [
      '시장금리가 이전보다 높은 수준에 있습니다',
      '주식시장의 가격 변동이 커진 상태입니다',
    ],
    influencePaths: [
      {
        condition: '높은 시장금리',
        path: '채권 금리가 매력적인 수준에 있어 예적금 및 채권 수요 자금 증가',
      },
      {
        condition: '높은 차입비용',
        path: '기업의 이자 비용 증가로 순이익 감소 우려 및 신규 투자 위축',
      },
      {
        condition: '물가 불확실성',
        path: '원자재 가격 자극 우려 및 실질 구매력의 하락 가능성 상존',
      },
    ],
    assets: [
      {
        type: 'STOCK',
        returnRate: -0.08,
        maxDrawdown: -0.15,
        chainId: 4,
        chain:
          '높은 차입비용과 미래이익 평가 하락으로 주식 평가에 부담, 가격 변동 확대',
      },
      {
        type: 'BOND',
        returnRate: -0.02,
        maxDrawdown: -0.04,
        chainId: 3,
        chain:
          '새 채권의 이자가 높아져 기존 고정금리 채권 가격은 하락, 받는 이자가 일부 상쇄',
      },
      {
        type: 'GOLD',
        returnRate: -0.01,
        maxDrawdown: -0.06,
        chainId: 5,
        chain: '이자 없는 금의 보유 기회비용이 커져 수요 압력 감소 가능',
      },
      {
        type: 'CASH',
        returnRate: 0.03,
        maxDrawdown: 0.0,
        chainId: 1,
        chain: '예적금·현금성 자산의 이자 수익 증가',
      },
    ],
  },
  {
    stage: 2,
    code: 'SLOWDOWN',
    title: '경기가 식는 시장',
    conditions: [
      '기업 이익 전망이 나빠지고 있습니다',
      '기준금리 인하 기대가 커진 상태입니다',
    ],
    influencePaths: [
      {
        condition: '이익 전망 악화',
        path: '기업 매출·이익 감소로 투자와 고용이 줄고 주식 평가에 부담',
      },
      {
        condition: '금리 인하 기대',
        path: '시장금리 하락 기대로 기존 채권 가격에 우호적, 예금 이자는 감소 방향',
      },
      {
        condition: '불확실성 확대',
        path: '안전자산·현금 선호 증가, 신용이 약한 발행자의 상환 위험 부각',
      },
    ],
    assets: [
      {
        type: 'STOCK',
        returnRate: -0.12,
        maxDrawdown: -0.2,
        chainId: 4,
        chain: '실적과 기대가 함께 낮아져 주가 하락, 가격 변동 확대',
      },
      {
        type: 'BOND',
        returnRate: 0.03,
        maxDrawdown: -0.02,
        chainId: 3,
        chain:
          '금리 인하 기대와 안전 선호로 국채 가격 상승 가능 (신용위험은 별도)',
      },
      {
        type: 'GOLD',
        returnRate: 0.03,
        maxDrawdown: -0.05,
        chainId: 5,
        chain: '불확실성 확대로 금 수요 증가 가능',
      },
      {
        type: 'CASH',
        returnRate: 0.02,
        maxDrawdown: 0.0,
        chainId: 1,
        chain: '대기 자금의 가치 부각, 금리 인하 시 이자는 줄어드는 방향',
      },
    ],
  },
  {
    stage: 3,
    code: 'INFLATION',
    title: '물가가 뛰는 시장',
    conditions: [
      '물가상승률이 목표치를 크게 웃돌고 있습니다',
      '기준금리 인상 기대가 커진 상태입니다',
    ],
    influencePaths: [
      {
        condition: '높은 물가상승률',
        path: '현금과 고정 이자의 실질 구매력 감소, 실물·가격형 자산 수요 증가 가능',
      },
      {
        condition: '금리 인상 기대',
        path: '시장금리 상승으로 기존 채권 가격 부담, 기업 차입비용 증가 전망',
      },
      {
        condition: '비용 상승',
        path: '원자재·임금 비용 증가로 가격 전가 능력에 따라 기업 이익 차이',
      },
    ],
    assets: [
      {
        type: 'STOCK',
        returnRate: -0.03,
        maxDrawdown: -0.12,
        chainId: 4,
        chain: '비용 증가와 금리 인상 기대로 이익 전망 불확실, 가격 변동 확대',
      },
      {
        type: 'BOND',
        returnRate: -0.04,
        maxDrawdown: -0.06,
        chainId: 3,
        chain: '고정 이자의 구매력 감소와 금리 인상 기대로 채권 가격 하락',
      },
      {
        type: 'GOLD',
        returnRate: 0.05,
        maxDrawdown: -0.05,
        chainId: 5,
        chain: '구매력 보전 수요로 금 수요 증가 가능 (달러·금리와 함께 작용)',
      },
      {
        type: 'CASH',
        returnRate: 0.02,
        maxDrawdown: 0.0,
        chainId: 1,
        chain:
          '명목 이자는 유지되지만 물가상승률이 더 높으면 실질 구매력은 감소',
      },
    ],
  },
  {
    stage: 4,
    code: 'WEAK_KRW',
    title: '원화가 약해진 시장',
    conditions: [
      '원·달러 환율이 크게 오른 상태입니다',
      '수입 물가 상승 압력이 커지고 있습니다',
    ],
    influencePaths: [
      {
        condition: '높은 환율',
        path: '국제 금가격이 같아도 원화 금가격 상승, 원화 현금의 해외 구매력 감소',
      },
      {
        condition: '수입 물가 압력',
        path: '국내 물가 상승 압력과 금리 인상 기대로 채권 가격 부담 가능',
      },
      {
        condition: '외국인 자금 흐름',
        path: '원화 약세 시 외국인 매도 유인과 수출기업 이익 기대가 엇갈려 주식 변동 확대',
      },
    ],
    assets: [
      {
        type: 'STOCK',
        returnRate: -0.02,
        maxDrawdown: -0.1,
        chainId: 4,
        chain:
          '외국인 자금 유출 우려와 수출기업 이익 기대가 엇갈려 가격 변동 확대',
      },
      {
        type: 'BOND',
        returnRate: -0.01,
        maxDrawdown: -0.03,
        chainId: 3,
        chain: '수입 물가·금리 인상 압력으로 채권 가격 부담 가능',
      },
      {
        type: 'GOLD',
        returnRate: 0.06,
        maxDrawdown: -0.04,
        chainId: 5,
        chain: '국제 금가격이 같아도 원화 금가격은 상승',
      },
      {
        type: 'CASH',
        returnRate: 0.02,
        maxDrawdown: 0.0,
        chainId: 1,
        chain: '원화 현금의 명목 이자는 유지, 해외 구매력은 감소',
      },
    ],
  },
];
