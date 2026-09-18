import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import AppLayout from '@/components/layout/AppLayout';

afterEach(() => vi.unstubAllGlobals());

function renderLayout(path: string, authenticated = true) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: () =>
        authenticated
          ? JSON.stringify({
              userId: 1,
              nickname: '사용자',
              accessToken: 'mock-token',
            })
          : null,
    },
  });
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('서비스 내비게이션', () => {
  it.each(['/home', '/learning', '/rehearsal', '/mypage'])(
    '%s에서 모바일 메뉴를 표시한다',
    (path) => {
      expect(renderLayout(path)).toContain('aria-label="모바일 주요 메뉴"');
    },
  );
  it.each(['/diagnosis', '/diagnosis/result', '/login', '/unknown'])(
    '%s에서는 고정 메뉴를 표시하지 않는다',
    (path) => {
      expect(renderLayout(path)).not.toContain('aria-label="모바일 주요 메뉴"');
    },
  );
  it('세션이 없으면 서비스 메뉴를 숨긴다', () => {
    expect(renderLayout('/home', false)).not.toContain(
      'aria-label="모바일 주요 메뉴"',
    );
  });
  it('홈에서는 모바일 학습 메뉴를 활성화하지 않는다', () => {
    const markup = renderLayout('/home');
    const bottomNav = markup.slice(
      markup.indexOf('aria-label="모바일 주요 메뉴"'),
    );
    expect(bottomNav).not.toContain('aria-current="page"');
  });
  it('데스크톱 주요 메뉴는 와이어프레임의 세 메뉴만 표시한다', () => {
    const markup = renderLayout('/rehearsal');
    const navStart = markup.indexOf('aria-label="주요 메뉴"');
    const primaryNav = markup.slice(
      navStart,
      markup.indexOf('</nav>', navStart),
    );

    expect(primaryNav).toContain('>학습<');
    expect(primaryNav).toContain('>전략 실험실<');
    expect(primaryNav).toContain('>마이 포트폴리오<');
    expect(primaryNav).not.toContain('>홈<');
  });
  it.each([
    ['/login', '아직 계정이 없나요?', '/signup', '회원가입'],
    ['/signup', '이미 계정이 있나요?', '/login', '로그인'],
  ])(
    '%s에서는 인증 화면 전용 헤더를 표시한다',
    (path, prompt, target, label) => {
      const markup = renderLayout(path, false);

      expect(markup).toContain(prompt);
      expect(markup).toContain(`href="${target}"`);
      expect(markup).toContain(`>${label}<`);
      expect(markup).not.toContain('>진단<');
    },
  );
});
