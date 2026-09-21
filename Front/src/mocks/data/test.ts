import type {
  TestContentResponse,
  TestQuestion,
  TestQuestionType,
  TestResultResponse,
} from '@/features/diagnosis/types';

interface QuestionSeed {
  id: string;
  type: TestQuestionType;
  scene: string;
  situation: string;
  question: string;
  responses: string[];
}

function question(seed: QuestionSeed): TestQuestion {
  return {
    ...seed,
    responses: seed.responses.map((text, index) => ({
      id: `${seed.id}-R0${index + 1}`,
      text,
      pinnedLast:
        seed.type === 'KNOWLEDGE' && index === seed.responses.length - 1,
    })),
  };
}

export const mockTestContent: TestContentResponse = {
  contentVersion: 'v4',
  questions: [
    question({
      id: 'TQ-01',
      type: 'TENDENCY',
      scene: '100만 원의 두 가지 미래',
      situation:
        '두 선택 모두 100만 원으로 시작하고, 결과가 움직이는 폭이 달라요.',
      question: '1년 뒤, 어느 결과가 더 편할까?',
      responses: [
        '95만~105만 원 사이, 크게 늘진 않아도 덜 흔들리는 쪽',
        '70만~140만 원 사이, 줄 수도 있지만 크게 늘 수 있는 쪽',
      ],
    }),
    question({
      id: 'TQ-02',
      type: 'TENDENCY',
      scene: '결과를 확인한 저녁',
      situation:
        '금액은 같지만, 하나는 실제 손실이고 다른 하나는 놓친 기회예요.',
      question: '어떤 일이 더 오래 아쉬울까?',
      responses: [
        '투자했다가 20만 원을 잃은 일',
        '안전하게 뒀다가 20만 원 벌 기회를 놓친 일',
      ],
    }),
    question({
      id: 'KQ-01',
      type: 'KNOWLEDGE',
      scene: '더 좋은 이자 상품의 등장',
      situation:
        '회사에 돈을 빌려주고 정해진 이자를 받는 상품을 샀어요. 그런데 비슷한 새 상품이 더 많은 이자를 주기 시작했어요.',
      question: '예전에 산 상품을 지금 판다면?',
      responses: [
        '받기로 한 이자는 그대로라 처음 가격과 비슷하게 판다',
        '새 상품보다 덜 매력적이라 처음보다 싸게 팔 수 있다',
        '새 상품에 맞춰 내가 받을 이자도 자동으로 늘어난다',
        '잘 모르겠어요',
      ],
    }),
    question({
      id: 'TQ-03',
      type: 'TENDENCY',
      scene: '수익이 난 날',
      situation: '앞으로 더 오를 수도 있지만, 다시 내려갈 수도 있어요.',
      question: '100만 원이 120만 원이 됐다.',
      responses: [
        '전부 그대로 두고 더 큰 상승을 기다린다',
        '절반은 현금으로 바꿔 지금 수익을 지킨다',
      ],
    }),
    question({
      id: 'KQ-02',
      type: 'KNOWLEDGE',
      scene: '통장 이자와 오른 물건값',
      situation:
        '통장 돈은 1년 동안 5% 늘고, 같은 동안 물건값은 평균 3% 올랐어요. 세금은 빼고 생각해요.',
      question: '실제로 더 살 수 있는 양은?',
      responses: [
        '통장 돈이 5% 늘었으니 살 수 있는 양도 5% 늘었다',
        '물건값도 올라 살 수 있는 양은 약 2%만 늘었다',
        '물건값이 3% 올랐으니 통장 돈의 가치는 3% 줄었다',
        '잘 모르겠어요',
      ],
    }),
    question({
      id: 'TQ-04',
      type: 'TENDENCY',
      scene: '첫 번째 하락 알림',
      situation: '더 떨어질지 다시 오를지는 아직 알 수 없어요.',
      question: '100만 원이 85만 원이 됐다!',
      responses: [
        '절반을 현금으로 바꿔 더 큰 손실 가능성을 줄인다',
        '전부 그대로 두고 추가 하락과 회복 가능성을 함께 받아들인다',
      ],
    }),
    question({
      id: 'TQ-05',
      type: 'TENDENCY',
      scene: '친구의 수익 인증',
      situation:
        '내가 고른 상품은 천천히 오르고 있고, 처음 선택한 이유도 그대로예요.',
      question: '친구가 산 상품만 빠르게 오른다!',
      responses: [
        '기회를 놓칠 수 있어도 처음 정한 계획을 유지한다',
        '늦게 따라가는 위험이 있어도 일부를 옮긴다',
      ],
    }),
    question({
      id: 'KQ-03',
      type: 'KNOWLEDGE',
      scene: '여러 회사인데 모두 같은 업종',
      situation:
        '열 개 회사에 나눠 투자했지만 모두 배터리 회사예요. 배터리 업계 전체에 안 좋은 소식이 생겼어요.',
      question: '여러 회사로 나누면 충분할까?',
      responses: [
        '회사 수가 많으니 다른 업종에 나눈 것과 비슷하다',
        '같은 업종이라 여러 회사가 함께 떨어질 수 있다',
        '회사 수보다 넣은 총금액만 알면 영향을 판단할 수 있다',
        '잘 모르겠어요',
      ],
    }),
    question({
      id: 'TQ-06',
      type: 'TENDENCY',
      scene: '시장이 더 내려간 날',
      situation: '시장이 왜 떨어졌는지, 언제 다시 오를지는 알 수 없어요.',
      question: '마침 여유자금이 더 생겼다.',
      responses: [
        '다음 기회를 위해 지금은 현금으로 남긴다',
        '회복할 때의 수익을 기대하며 몇 번에 나눠 더 넣는다',
      ],
    }),
    question({
      id: 'TQ-07',
      type: 'TENDENCY',
      scene: '잘 모르는 새로운 투자',
      situation:
        '설명을 읽어도 아직 확신은 없고, 기다리는 동안 가격이 움직일 수도 있어요.',
      question: '관심 가는 투자상품이 생겼다.',
      responses: [
        '작은 금액부터 넣어 보며 직접 배운다',
        '기회를 놓치더라도 충분히 이해할 때까지 기다린다',
      ],
    }),
    question({
      id: 'KQ-04',
      type: 'KNOWLEDGE',
      scene: '1년을 못 채운 저축',
      situation:
        '1년을 채우면 높은 이자를 주는 저축 통장에 돈을 넣었어요. 급하게 중간에 꺼내려고 해요.',
      question: '6개월 만에 꺼내면 이자는?',
      responses: [
        '기간의 절반을 채웠으니 약속한 이자의 절반을 받는다',
        '중간에 꺼낼 때 적용되는 별도의 낮은 이자를 받을 수 있다',
        '은행이 처음 안내한 높은 이자 조건이 그대로 적용된다',
        '잘 모르겠어요',
      ],
    }),
    question({
      id: 'TQ-08',
      type: 'TENDENCY',
      scene: '100만 원 여행의 마지막 선택',
      situation: '두 길 모두 장단점이 있고, 어디까지 갈지는 아직 알 수 없어요.',
      question: '내 투자 여행이 길이라면?',
      responses: [
        '속도는 느려도 예상한 범위 안에서 걷는 길',
        '길을 잃을 수도 있지만 새로운 지름길을 찾는 길',
      ],
    }),
  ],
};

export const mockTestResult: TestResultResponse = {
  contentVersion: 'v4',
  tendency: {
    type: 'MODERATE',
    name: '위험중립형 햄스터',
    description:
      '안정성을 챙기면서도 성장 기회를 놓치지 않는 균형 잡힌 선택을 했어요.',
  },
  journeySummaries: [
    { questionId: 'TQ-01', text: '첫 선택에서는 큰 변화보다 편안함을 골랐고' },
    {
      questionId: 'TQ-04',
      text: '15% 하락에서는 추가 손실을 줄이는 쪽을 골랐고',
    },
    {
      questionId: 'TQ-06',
      text: '추가 여유자금은 다음 기회를 위해 남겼고',
    },
    {
      questionId: 'TQ-08',
      text: '마지막에는 예상할 수 있는 길을 골랐어요',
    },
  ],
  knowledge: {
    correctCount: 2,
    totalCount: 4,
  },
  unfamiliarConcepts: [
    {
      conceptTag:
        '새 상품의 이자가 높아지면 기존의 낮은 이자 상품은 값이 내려갈 수 있어요',
      chapter: 1,
      bundle: 2,
      pageId: 'C1-07',
    },
    {
      conceptTag:
        '정해진 기간을 채우지 못하면 처음 안내된 이자보다 낮은 이자가 적용될 수 있어요',
      chapter: 1,
      bundle: 4,
      pageId: 'C1-15',
    },
  ],
};
