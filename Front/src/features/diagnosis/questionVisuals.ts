import kq01Image from '@/assets/diagnosis/questions/kq-01.jpg';
import kq02Image from '@/assets/diagnosis/questions/kq-02.jpg';
import kq03Image from '@/assets/diagnosis/questions/kq-03.jpg';
import kq04Image from '@/assets/diagnosis/questions/kq-04.jpg';
import tq01Image from '@/assets/diagnosis/questions/tq-01.jpg';
import tq02Image from '@/assets/diagnosis/questions/tq-02.jpg';
import tq03Image from '@/assets/diagnosis/questions/tq-03.jpg';
import tq04Image from '@/assets/diagnosis/questions/tq-04.jpg';
import tq05Image from '@/assets/diagnosis/questions/tq-05.jpg';
import tq06Image from '@/assets/diagnosis/questions/tq-06.jpg';
import tq07Image from '@/assets/diagnosis/questions/tq-07.jpg';
import tq08Image from '@/assets/diagnosis/questions/tq-08.jpg';

export interface QuestionVisual {
  symbol: string;
  description: string;
  image?: {
    src: string;
    alt: string;
  };
}

export const questionVisuals: Record<string, QuestionVisual> = {
  'TQ-01': {
    symbol: '💰',
    description:
      '100만 원에서 시작하는 두 개의 길. 완만한 길과 크게 오르내리는 길을 비교하는 개미',
    image: {
      src: tq01Image,
      alt: '완만한 길과 크게 오르내리는 길을 비교하는 개미',
    },
  },
  'TQ-02': {
    symbol: '🌙',
    description:
      '실제 손실을 나타내는 빈 동전 주머니와 지나간 수익 기회 사이에서 고민하는 개미',
    image: {
      src: tq02Image,
      alt: '실제 손실과 지나간 수익 기회 사이에서 고민하는 개미',
    },
  },
  'KQ-01': {
    symbol: '📄',
    description:
      '적은 이자의 기존 투자 약속과 더 많은 이자의 새 투자 약속 가격을 비교하는 개미',
    image: {
      src: kq01Image,
      alt: '이자가 다른 두 투자 약속의 가격을 비교하는 개미',
    },
  },
  'TQ-03': {
    symbol: '📈',
    description:
      '투자금이 늘어난 화면 앞에서 계속 보유하거나 일부를 현금으로 옮길지 고민하는 개미',
    image: {
      src: tq03Image,
      alt: '수익이 난 투자금을 계속 보유할지 고민하는 개미',
    },
  },
  'KQ-02': {
    symbol: '🧾',
    description:
      '통장 잔액과 장바구니 속 물건 가격이 함께 오른 상황에서 통장과 영수증을 비교하는 개미',
    image: {
      src: kq02Image,
      alt: '통장 잔액과 오른 물건 가격을 비교하는 개미',
    },
  },
  'TQ-04': {
    symbol: '📉',
    description:
      '투자금이 줄어든 화면 앞에서 절반을 현금으로 바꾸거나 그대로 기다릴지 고민하는 개미',
    image: {
      src: tq04Image,
      alt: '손실이 난 투자금을 현금으로 바꿀지 고민하는 개미',
    },
  },
  'TQ-05': {
    symbol: '📱',
    description:
      '친구 상품의 가파른 상승 그래프와 내 상품의 완만한 상승 그래프를 비교하는 개미',
    image: {
      src: tq05Image,
      alt: '친구의 투자 상품과 자신의 투자 상품을 비교하는 개미',
    },
  },
  'KQ-03': {
    symbol: '🏭',
    description:
      '같은 배터리 업종에 속한 여러 회사가 업계 소식에 함께 흔들리는 모습을 보는 개미',
    image: {
      src: kq03Image,
      alt: '같은 업종의 여러 회사가 함께 흔들리는 모습을 보는 개미',
    },
  },
  'TQ-06': {
    symbol: '🪙',
    description:
      '하락한 차트 앞에서 여유자금을 현금으로 남기거나 나누어 투자할지 고민하는 개미',
    image: {
      src: tq06Image,
      alt: '여유자금을 현금으로 남길지 나누어 투자할지 고민하는 개미',
    },
  },
  'TQ-07': {
    symbol: '🔎',
    description:
      '새 투자상품을 작은 금액으로 경험하거나 더 알아본 뒤 시작할지 고민하는 개미',
    image: {
      src: tq07Image,
      alt: '새 투자 상품을 언제 시작할지 고민하는 개미',
    },
  },
  'KQ-04': {
    symbol: '📅',
    description:
      '저축 통장과 절반만 지난 달력을 보며 중간에 꺼낼 때 받을 이자를 고민하는 개미',
    image: {
      src: kq04Image,
      alt: '저축을 중간에 해지할 때 받을 이자를 고민하는 개미',
    },
  },
  'TQ-08': {
    symbol: '🛤️',
    description:
      '익숙하고 일정한 길과 새로운 지름길이 나타나는 모험적인 길 사이에서 고민하는 개미',
    image: {
      src: tq08Image,
      alt: '익숙한 길과 새로운 지름길 사이에서 고민하는 개미',
    },
  },
};

export function visualForQuestion(questionId: string): QuestionVisual {
  return (
    questionVisuals[questionId] ?? {
      symbol: '💡',
      description: '이 문항의 장면을 표현하는 일러스트를 준비하고 있어요.',
    }
  );
}
