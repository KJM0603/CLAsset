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

  it('히어로가 로고 모핑 스크럽 구간과 출발 자리를 갖춘다', () => {
    const html = markup();

    expect(html).toContain('data-scrub="true"');
    expect(html).toContain('landing-hero__anchor');
    // 헤더는 로고 자리를 잡아만 두고, 모핑이 앉기 전까지 투명하게 비워 둔다.
    expect(html).toContain('landing-header__slot');
    expect(html).toContain('opacity:0');
  });

  it('모든 이미지에 대체 텍스트 속성을 제공한다', () => {
    const imageTags = markup().match(/<img\b[^>]*>/g) ?? [];

    expect(imageTags.length).toBeGreaterThan(0);
    expect(imageTags.every((tag) => /\salt="[^"]*"/.test(tag))).toBe(true);
  });

  it('배분 예시를 바꾸면 수익률과 최대 낙폭이 함께 바뀐다', async () => {
    renderPage();
    // 보관함 카드가 같은 지표를 보여 주므로 실험실 패널 안으로 범위를 좁힌다.
    const panel = within(
      document.querySelector<HTMLElement>('.landing-lab__panel')!,
    );

    expect(panel.getByText('+10.0%')).toBeTruthy();
    expect(panel.getByText('−20.0%')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: '안정형' }));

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
});
