// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import TutorReply from './TutorReply';
import type { TutorTurnResponse } from './types';

afterEach(cleanup);

function response(url: string | null): TutorTurnResponse {
  return {
    turnId: 'rag-turn',
    source: 'LLM',
    scopeId: 'P',
    factIds: [],
    issueIds: [],
    explanation: {
      feedback: null,
      body: '채권에도 위험이 있을 수 있어요.',
      limit: null,
      conceptIds: [],
      misconceptionIds: [],
    },
    next: null,
    notice: null,
    knowledge: {
      status: 'CITED',
      corpusVersion: 'test-corpus',
      retrieverVersion: 'test-retriever',
      references: [
        {
          id: 'N04',
          title: '채권의 위험과 현금화',
          limit: '원금 보장을 뜻하지 않아요.',
          citations: [
            {
              id: 'SEC-BONDS',
              title: 'SEC 채권 안내',
              authority: 'government_regulator',
              url,
            },
            {
              id: 'LOCAL-C1',
              title: '서비스 계산·학습 기준',
              authority: 'project_first_party',
              url: null,
            },
          ],
        },
      ],
    },
  };
}

function show(reply: TutorTurnResponse) {
  render(
    <MemoryRouter>
      <TutorReply
        response={reply}
        portfolioId={1}
        scope={mockResultInterpretation.overview}
        concepts={[]}
        misconceptions={[]}
        issues={null}
      />
    </MemoryRouter>,
  );
}

it('실제 참조한 자료의 출처와 적용 범위를 펼쳐 볼 수 있다', async () => {
  show(response('https://www.investor.gov/bonds'));
  expect(screen.queryByRole('link')).toBeNull();
  await userEvent.click(
    screen.getByRole('button', { name: '설명 근거 · 채권의 위험과 현금화' }),
  );
  const link = screen.getByRole('link', { name: 'SEC 채권 안내' });
  expect(link.getAttribute('href')).toBe('https://www.investor.gov/bonds');
  expect(link.getAttribute('rel')).toContain('noopener');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(
    screen.getByText('적용 범위 · 원금 보장을 뜻하지 않아요.'),
  ).toBeTruthy();
  expect(screen.getByText('서비스 계산·학습 기준')).toBeTruthy();
});

it.each([
  'javascript:alert(1)',
  'https://www.investor.gov.evil.example/bonds',
  'https://attacker@www.investor.gov/bonds',
  'http://www.investor.gov/bonds',
  'not-a-url',
])('허용하지 않은 출처 URL을 링크로 만들지 않는다: %s', async (url) => {
  show(response(url));
  await userEvent.click(
    screen.getByRole('button', { name: '설명 근거 · 채권의 위험과 현금화' }),
  );
  expect(screen.queryByRole('link')).toBeNull();
});

it('답변 보류 시 사용하지 않은 검색 후보를 출처처럼 표시하지 않는다', () => {
  const reply = response('https://www.investor.gov/bonds');
  reply.source = 'TEMPLATE_ABSTAIN';
  reply.knowledge!.status = 'INSUFFICIENT';
  reply.explanation.body = '현재 근거로 확인할 수 없어요.';
  show(reply);
  expect(screen.getByText('추가 확인 필요')).toBeTruthy();
  expect(screen.getByText('현재 근거로 확인할 수 없어요.')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
});

it('이전 버전 응답은 근거 필드 없이도 표시된다', () => {
  const reply = response(null);
  delete reply.knowledge;
  show(reply);
  expect(screen.getByText('채권에도 위험이 있을 수 있어요.')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it.each([
  'https://kind.krx.co.kr/external/disclosure.htm',
  'https://m.krx.co.kr/contents/faq.jsp',
])('공식 KRX 하위 도메인의 자료 링크를 허용한다: %s', async (url) => {
  show(response(url));
  await userEvent.click(
    screen.getByRole('button', { name: '설명 근거 · 채권의 위험과 현금화' }),
  );
  expect(screen.getByRole('link').getAttribute('href')).toBe(url);
});

it.each([
  'https://kind.krx.co.kr.evil.example/x',
  'https://attacker@m.krx.co.kr/x',
])('추가 KRX 도메인의 위장 주소는 허용하지 않는다: %s', async (url) => {
  show(response(url));
  await userEvent.click(
    screen.getByRole('button', { name: '설명 근거 · 채권의 위험과 현금화' }),
  );
  expect(screen.queryByRole('link')).toBeNull();
});
