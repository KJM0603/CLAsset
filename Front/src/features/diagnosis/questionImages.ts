import qIntro from '@/assets/diagnosis/q-intro.jpg';
import q1 from '@/assets/diagnosis/q1.jpg';
import q2 from '@/assets/diagnosis/q2.jpg';
import q3 from '@/assets/diagnosis/q3.jpg';
import q4 from '@/assets/diagnosis/q4.jpg';
import q5 from '@/assets/diagnosis/q5.jpg';
import q6 from '@/assets/diagnosis/q6.jpg';
import q7 from '@/assets/diagnosis/q7.jpg';
import q8 from '@/assets/diagnosis/q8.jpg';

export interface QuestionImage {
  src: string;
  alt: string;
}

export const introImage: QuestionImage = {
  src: qIntro,
  alt: '상 위에 놓인 100만원 뭉치를 보고 놀란 개미',
};

/**
 * API 응답에는 이미지와 대체 텍스트가 없어서 문항 식별자로 로컬 매핑한다.
 * 매핑이 없는 문항은 이미지 없이 렌더링한다.
 */
export const questionImages: Record<string, QuestionImage> = {
  'TQ-01': {
    src: q1,
    alt: '주식·채권·금·현금 네 칸 앞에서 총 100만원 주머니를 든 개미',
  },
  'TQ-02': {
    src: q2,
    alt: '주식 ETF 진열대와 개별 주식 진열대 사이에 선 개미',
  },
  'TQ-03': {
    src: q3,
    alt: '신문 1면을 읽는 개미와 여러 회사가 담긴 ETF 바구니',
  },
  'TQ-04': { src: q4, alt: '100만원이 85만원으로 줄어든 화면 앞에 선 개미' },
  'TQ-05': {
    src: q5,
    alt: '지나온 경로가 다른 두 개미가 같은 110만원 팻말을 들고 마주 앉은 모습',
  },
  'TQ-06': { src: q6, alt: '채권 증서를 들고 문 닫은 가게 앞에 선 개미' },
  'TQ-07': {
    src: q7,
    alt: '작년 3,000원·올해 3,600원 김밥 팻말과 서랍 속 현금',
  },
  'TQ-08': { src: q8, alt: '설날 아침 떡국 상 앞에서 생각에 잠긴 개미' },
};

export const allQuestionImages: QuestionImage[] = [
  introImage,
  ...Object.values(questionImages),
];
