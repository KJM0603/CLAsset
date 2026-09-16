// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import LogoMorphPrototypePage from './LogoMorphPrototypePage';

afterEach(cleanup);

function renderPage() {
  render(
    <MemoryRouter>
      <LogoMorphPrototypePage />
    </MemoryRouter>,
  );
  return {
    wedges: () =>
      Array.from(
        document.querySelectorAll<SVGPathElement>('.morph-mark__svg path'),
      ),
    scrubTo: (value: number) =>
      fireEvent.change(screen.getByRole('slider'), {
        target: { value: String(value) },
      }),
  };
}

describe('LogoMorphPrototypePage', () => {
  it('진행도와 무관하게 여섯 조각이 유효한 path를 그린다', () => {
    const { wedges, scrubTo } = renderPage();

    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      scrubTo(t);
      const paths = wedges();
      expect(paths).toHaveLength(6);
      for (const path of paths) {
        const d = path.getAttribute('d') ?? '';
        expect(d).not.toContain('NaN');
        expect(d.startsWith('M ')).toBe(true);
      }
    }
  });

  it('시작은 자산 배분 색, 끝은 로고 C의 색으로 맞춰진다', () => {
    const { wedges, scrubTo } = renderPage();

    scrubTo(0);
    // 주식 40%는 두 조각이 붙어 하나로 보이므로 앞 두 조각 색이 같아야 한다.
    expect(wedges()[0].getAttribute('fill')).toBe('rgb(27 100 218)');
    expect(wedges()[1].getAttribute('fill')).toBe('rgb(27 100 218)');
    expect(wedges()[5].getAttribute('fill')).toBe('rgb(18 161 93)');

    scrubTo(1);
    // logo-classet.png에서 계측한 값. 로고를 바꾸면 이 테스트가 먼저 깨진다.
    expect(wedges()[0].getAttribute('fill')).toBe('rgb(42 65 136)');
    expect(wedges()[5].getAttribute('fill')).toBe('rgb(52 139 253)');
  });

  it('끝에서는 직접 그린 C가 원본 로고 이미지로 교체된다', () => {
    const { scrubTo } = renderPage();
    const svg = document.querySelector<SVGSVGElement>('.morph-mark__svg')!;
    const logoC = document.querySelector<HTMLImageElement>(
      '.morph-mark__logo-c',
    )!;

    scrubTo(0.5);
    expect(svg.style.opacity).toBe('1');
    expect(logoC.style.opacity).toBe('0');

    scrubTo(1);
    expect(svg.style.opacity).toBe('0');
    expect(logoC.style.opacity).toBe('1');
  });

  it('로고 글자는 모핑이 끝날 무렵에만 나타난다', () => {
    const { scrubTo } = renderPage();
    const letters = document.querySelector<HTMLImageElement>(
      '.morph-mark__letters',
    )!;

    scrubTo(0);
    expect(letters.style.opacity).toBe('0');

    scrubTo(1);
    expect(letters.style.opacity).toBe('1');
  });
});
