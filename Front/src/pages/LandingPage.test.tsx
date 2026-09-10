import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import LandingPage from './LandingPage';

function renderLandingPage() {
  return renderToStaticMarkup(
    <MemoryRouter>
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('LandingPage', () => {
  it('모든 테스트 시작 CTA를 진단 페이지로 연결한다', () => {
    const markup = renderLandingPage();

    expect(markup.match(/href="\/diagnosis"/g)).toHaveLength(2);
    expect(markup).toContain('href="/login"');
    expect(markup).toContain('href="/signup"');
  });

  it('핵심 콘텐츠를 탐색할 수 있는 시맨틱 구조를 제공한다', () => {
    const markup = renderLandingPage();

    expect(markup.match(/<h1\b/g)).toHaveLength(1);
    expect(markup).toContain('id="value"');
    expect(markup).toContain('id="rehearsal"');
    expect(markup).toContain('id="growth"');
    expect(markup).toContain('aria-label="배분 예시 선택"');
    expect(markup).toContain('aria-pressed="true"');
  });

  it('모든 콘텐츠 이미지에 대체 텍스트 속성을 제공한다', () => {
    const markup = renderLandingPage();
    const imageTags = markup.match(/<img\b[^>]*>/g) ?? [];

    expect(imageTags.length).toBeGreaterThan(0);
    expect(imageTags.every((tag) => /\salt="[^"]*"/.test(tag))).toBe(true);
  });
});
