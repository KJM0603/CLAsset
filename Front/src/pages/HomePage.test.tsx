import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import HomePage from '@/pages/HomePage';

describe('HomePage', () => {
  it('초기 학습 잠금과 독립된 리허설 진입을 제공한다', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(markup).toContain('회원님');
    expect(markup).toContain('Chapter 1을 완료하면 열려요.');
    expect(markup).toContain('Chapter 2를 완료하면 열려요.');
    expect(markup).toContain('href="/rehearsal"');
    expect(markup).toContain('href="/learning"');
    expect(markup).not.toContain('role="progressbar"');
    expect(markup.match(/<h1\b/g)).toHaveLength(1);
  });
});
