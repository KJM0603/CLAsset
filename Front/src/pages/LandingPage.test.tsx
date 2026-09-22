// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import LandingPage from './LandingPage';

function markup() {
  return renderToStaticMarkup(
    <MemoryRouter>
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('LandingPage', () => {
  it('테스트 시작 CTA와 인증 진입점을 연결한다', () => {
    const html = markup();

    expect(html.match(/href="\/diagnosis"/g)).toHaveLength(2);
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/signup"');
  });

  it('헤더 내비게이션이 가리키는 섹션을 모두 제공한다', () => {
    const html = markup();

    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('id="features"');
    expect(html).toContain('id="lab"');
    expect(html).toContain('id="learning"');
  });

  it('히어로가 알 비행 스크럽 구간과 출발 자리를 갖춘다', () => {
    const html = markup();

    expect(html).toContain('data-scrub="true"');
    expect(html).toContain('landing-hero__map');
    // 스크립트가 알을 띄우기 전에도 지도 위 발판에 알이 그대로 서 있어야 한다.
    expect(html).toContain('landing-hero__nest');
    expect(html).toContain('landing-hero__egg');
  });

  it('연출을 켤 수 없으면 레일이 알을 기다리지 않는다', () => {
    const html = markup();

    // 서버 렌더에는 잴 것이 없어 비행이 서지 않는다. 그때는 네 단계를 그냥 보여 준다.
    expect(html).toContain('data-waiting="false"');
    expect(html).not.toContain('landing-flying-egg');
  });

  it('모든 이미지에 대체 텍스트 속성을 제공한다', () => {
    const imageTags = markup().match(/<img\b[^>]*>/g) ?? [];

    expect(imageTags.length).toBeGreaterThan(0);
    expect(imageTags.every((tag) => /\salt="[^"]*"/.test(tag))).toBe(true);
  });

  /*
   * 변환한 파일을 만들어 두고 연결을 빠뜨리면 원본 PNG 를 그대로 받는다. 바이트는 그대로인데
   * 산출물만 늘어난 상태라 화면으로는 티가 나지 않는다. 마크업에서 직접 막는다.
   */
  it('원본 PNG 대신 변환한 이미지를 연결한다', () => {
    const imageTags = markup().match(/<img\b[^>]*>/g) ?? [];

    expect(imageTags.every((tag) => !/src="[^"]*\.png"/.test(tag))).toBe(true);
  });

  it('지도에 폭 후보와 표시 폭을 함께 준다', () => {
    const map = markup().match(/<img\b[^>]*world-map[^>]*>/)?.[0] ?? '';

    expect(map).toMatch(/srcset="[^"]*\d+w/i);
    // sizes 를 100vw 로 뭉뚱그리면 좁은 화면에서도 가장 큰 후보를 고른다.
    expect(map).toMatch(/sizes="[^"]+"/i);
    expect(map).not.toMatch(/sizes="100vw"/i);
    expect(map).toMatch(/fetchpriority="high"/i);
  });

  it('배분 예시를 바꾸면 수익률과 최대 낙폭이 함께 바뀐다', async () => {
    renderPage();
    // 보관함 카드가 같은 지표를 보여 주므로 실험실 패널 안으로 범위를 좁힌다.
    const panel = within(
      document.querySelector<HTMLElement>('.landing-lab__panel')!,
    );

    expect(panel.getByText('+10.0%')).toBeTruthy();
    expect(panel.getByText('−20.0%')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: '안전추구형' }));

    expect(panel.getByText('+9.4%')).toBeTruthy();
    expect(panel.getByText('−11.2%')).toBeTruthy();
  });

  it('낙폭 구간과 겹치는 경제 이슈를 출처와 함께 보여 준다', () => {
    renderPage();

    expect(screen.getAllByText('WHO의 코로나19 팬데믹 선언').length).toBe(2);
    expect(screen.getAllByText(/출처 · World Health Organization/).length).toBe(
      2,
    );
  });

  // 학습 확인 문제에는 정답이 있어 '정답 0개'는 쓰지 않는다. 빈 네 번째 칸도 남기지 않는다.
  it('구성 요약을 세 항목으로만 보여 준다', () => {
    renderPage();

    const grid = document.querySelector('.landing-facts__grid')!;

    expect(grid.children).toHaveLength(3);
    expect(grid.textContent).not.toContain('정답');
  });

  // 예시 수치가 서비스가 계산해 준 결과처럼 읽히면 안 된다.
  it('실험실 미리보기의 예시 데이터임을 지표와 이슈 카드에서 밝힌다', () => {
    renderPage();

    const panel = document.querySelector<HTMLElement>('.landing-lab__panel')!;

    expect(panel.textContent).toContain('실제 백테스트 결과가 아니에요.');
    expect(panel.textContent).toContain(
      '서비스에서 조회된 결과가 아닌 화면 구성 예시예요.',
    );
  });
});
