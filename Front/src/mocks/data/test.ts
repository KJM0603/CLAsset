import type {
  TestContentResponse,
  TestResultResponse,
} from '@/features/diagnosis/types';

export const mockTestContent: TestContentResponse = {
  testVersion: 'test-2026-09-07.v1',
  questions: [
    {
      id: 'TQ-01',
      type: 'TENDENCY',
      situation: null,
      question: '100만원, 어떻게 나눌래요?',
      responses: [
        { id: 'TQ-01-R01', text: '현금은 베개 밑이 최고' },
        { id: 'TQ-01-R02', text: '골고루, 한식 뷔페처럼' },
        { id: 'TQ-01-R03', text: '주식 크게, 심장도 크게' },
        { id: 'TQ-01-R04', text: '다 주식, 심장은 튼튼하니까' },
      ],
    },
    {
      id: 'TQ-02',
      type: 'TENDENCY',
      situation:
        '여기서 ETF는 여러 회사 주식을 한 묶음에 담은 주식 ETF예요. 종합선물세트 같은 거죠.',
      question: '주식은 어떻게 살래요?',
      responses: [
        {
          id: 'TQ-02-R01',
          text: '세트로만요. 회사 고르는 건 제 일이 아니에요',
        },
        {
          id: 'TQ-02-R02',
          text: '세트 위주로요. 근데 그 회사 하나는 좀 사고 싶어요. 조금만요',
        },
        { id: 'TQ-02-R03', text: '반반이요. 치킨도 반반이잖아요' },
        {
          id: 'TQ-02-R04',
          text: '제가 믿는 회사 한두 곳에 몰아요. 저는 보는 눈이 있거든요',
        },
      ],
    },
    {
      id: 'TQ-03',
      type: 'KNOWLEDGE',
      situation:
        '내가 ETF를 샀다고 해 볼게요. 그 안에 든 회사 하나가 뉴스 1면에 나왔어요. 좋은 뉴스는 아니었어요.',
      question: '그 회사 주가가 반토막 났어요. 내 ETF는?',
      responses: [
        {
          id: 'TQ-03-R01',
          text: '세트니까 무사해요. 세트는 방탄이에요',
        },
        {
          id: 'TQ-03-R02',
          text: '그 회사 몫 안에서만 영향을 받아요. 나머지 회사들은 남 일이라는 듯 각자 움직이고요',
        },
        {
          id: 'TQ-03-R03',
          text: '내 ETF 통째로 반토막이에요. 다 같이 망했어요',
        },
        {
          id: 'TQ-03-R04',
          text: '잘 모르겠어요. 일단 뉴스부터 볼게요',
        },
      ],
    },
    {
      id: 'TQ-04',
      type: 'TENDENCY',
      situation:
        '몇 달 뒤, 시장이 크게 흔들려서 내 100만원이 85만원이 됐다고 해 볼게요. 15만원이 사라졌어요. 치킨 일곱 마리예요.',
      question: '15만원이 증발했다',
      responses: [
        {
          id: 'TQ-04-R01',
          text: '잠이 안 와요. 새벽 세 시에 계좌를 열어 봐요. 또 열어 봐요',
        },
        {
          id: 'TQ-04-R02',
          text: '조마조마해요. 근데 일단 기다려요. 손은 떨려요',
        },
        {
          id: 'TQ-04-R03',
          text: '예상했어요. 그대로 둬요. 저녁 메뉴나 고민해요',
        },
        {
          id: 'TQ-04-R04',
          text: '세일이네요? 여유가 있다면 더 넣고 싶어요',
        },
      ],
    },
    {
      id: 'TQ-05',
      type: 'KNOWLEDGE',
      situation:
        '동창회예요. 친구 둘이 자랑을 시작해요. 둘 다 1년 전 100만원이 지금 110만원이 됐대요. 그런데 A는 중간에 95만원까지만 내려갔었고, B는 70만원까지 갔다가 올라왔대요. B는 그 사이 흰머리가 늘었대요.',
      question: '두 사람은 같은 1년을 보냈을까요?',
      responses: [
        {
          id: 'TQ-05-R01',
          text: '끝이 같으니 같은 1년이에요. 흰머리는 원래 나는 거예요',
        },
        {
          id: 'TQ-05-R02',
          text: '끝은 같지만 B는 훨씬 큰 하락을 견뎌야 했어요. 흰머리가 증거예요',
        },
        {
          id: 'TQ-05-R03',
          text: 'B가 더 실력자예요. 70에서 110까지 끌어올렸잖아요',
        },
        {
          id: 'TQ-05-R04',
          text: '잘 모르겠어요. 일단 둘 다 축하해 줄게요',
        },
      ],
    },
    {
      id: 'TQ-06',
      type: 'KNOWLEDGE',
      situation:
        '올해 초, 나는 어떤 회사에 100만원을 빌려주고 채권을 받았어요. 1년 뒤에 갚고 이자도 준다고 약속했어요.',
      question: '그런데 그 회사가 망했어요. 내 100만원은?',
      responses: [
        {
          id: 'TQ-06-R01',
          text: '나라가 대신 갚아 줘요. 그러라고 나라가 있는 거예요',
        },
        {
          id: 'TQ-06-R02',
          text: '못 받을 수도 있어요. 빌려준 돈이니까요. 약속은 약속이지만 갚을 사람이 없어요',
        },
        {
          id: 'TQ-06-R03',
          text: '채권은 무조건 돌려받아요. 그래서 이름이 채권이에요',
        },
        {
          id: 'TQ-06-R04',
          text: '잘 모르겠어요. 일단 그 회사에 전화해 볼게요',
        },
      ],
    },
    {
      id: 'TQ-07',
      type: 'KNOWLEDGE',
      situation:
        '작년에 3,000원이던 김밥이 3,600원이 됐어요. 나한테 통보도 없이요.',
      question:
        '서랍에 1년 내내 그대로 넣어 둔 현금이 있다고 해 볼게요. 그 돈은?',
      responses: [
        {
          id: 'TQ-07-R01',
          text: '숫자 그대로니까 아무 손해 없어요. 서랍은 안전지대예요',
        },
        {
          id: 'TQ-07-R02',
          text: '숫자는 그대로인데 살 수 있는 김밥이 줄었어요. 돈이 조용히 쪼그라든 거예요',
        },
        {
          id: 'TQ-07-R03',
          text: '서랍 속 지폐 숫자도 줄어들어요. 김밥이 훔쳐 갔어요',
        },
        {
          id: 'TQ-07-R04',
          text: '잘 모르겠어요. 김밥 먹고 생각할래요',
        },
      ],
    },
    {
      id: 'TQ-08',
      type: 'TENDENCY',
      situation: '새해가 밝았어요. 떡국을 먹으며 생각해요.',
      question: '내년 이맘때 내 돈이 어떻게 되어 있으면 좋겠어요?',
      responses: [
        {
          id: 'TQ-08-R01',
          text: '지금 그대로만 지켜도 충분해요. 줄어드는 건 절대 싫어요. 절대요',
        },
        {
          id: 'TQ-08-R02',
          text: '예금 이자보다 조금 더요. 조금 줄어드는 건 참아요. 참을 수 있어요',
        },
        {
          id: 'TQ-08-R03',
          text: '물가보다 확실히 더요. 꽤 줄어드는 시기가 있어도 괜찮아요. 잠은 잘 자요',
        },
        {
          id: 'TQ-08-R04',
          text: '크게 불리고 싶어요. 크게 줄어드는 시기도 감수해요. 심장은 소모품이에요',
        },
      ],
    },
  ],
};

export const mockTestResult: TestResultResponse = {
  testVersion: mockTestContent.testVersion,
  tendency: {
    type: 'HAMSTER',
    name: '햄스터',
    subtitle: '골고루 나눠 담기',
    description:
      '볼주머니 양쪽에 균등하게 채우는 분. 한쪽만 채우면 얼굴이 기울어서요',
  },
  knowledge: {
    level: 'MIDDLE',
    text: '절반쯤 익숙해요',
    description: null,
    correctCount: 2,
    totalCount: 4,
  },
  unfamiliarConcepts: [
    {
      conceptTag: '수익률과 최대 낙폭은 다른 얘기',
      chapter: 1,
      bundle: 7,
    },
    {
      conceptTag: '돈의 숫자와 살 수 있는 양은 다르다',
      chapter: 1,
      bundle: 1,
    },
  ],
};
