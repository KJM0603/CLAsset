import { useEffect, useState, type RefObject } from 'react';

/**
 * 자산 배분 도넛을 로고의 C로 바꾸는 연출에 쓰는 기하값과 보간 도구.
 *
 * 조각 각도와 색은 logo-classet.png에서 직접 계측했다. 도넛 → C는 임의 path 모핑이 아니라
 * 각도·반지름·색만 보간하면 되므로 GSAP MorphSVG 같은 외부 플러그인이 필요 없다.
 */
export const LOGO = {
  /** 로고 PNG 좌표계에서 C의 중심과 바깥 반지름 */
  cx: 314.5,
  cy: 314.5,
  outer: 312.5,
  imageWidth: 2576,
  imageHeight: 630,
  /** PNG에서 글자(LAsset)가 시작하는 x 비율 */
  lettersClip: 630 / 2576,
} as const;

/** C의 지름 대비 로고 전체 폭 */
export const LOGO_RATIO = LOGO.imageWidth / LOGO.imageHeight;

/** 로고 상자 왼쪽 끝에서 C 중심까지의 거리. C 지름에 곱해서 쓴다. */
export const C_CENTER_RATIO = LOGO.cx / LOGO.imageHeight;

/** 12시에서 시계 방향 각도. from = 자산 배분 도넛, to = 로고의 C. */
export const WEDGES = [
  { from: [0, 72], to: [19.5, 63.5], fromColor: '#1b64da', toColor: '#2a4188' },
  {
    from: [72, 144],
    to: [121, 160.5],
    fromColor: '#1b64da',
    toColor: '#1468fb',
  },
  {
    from: [144, 198],
    to: [162.5, 209.5],
    fromColor: '#46b6de',
    toColor: '#93cbfd',
  },
  {
    from: [198, 252],
    to: [210.5, 250],
    fromColor: '#46b6de',
    toColor: '#a9d8fd',
  },
  {
    from: [252, 288],
    to: [252.5, 303.5],
    fromColor: '#f2c66d',
    toColor: '#76bcfd',
  },
  {
    from: [288, 360],
    to: [304.5, 376],
    fromColor: '#12a15d',
    toColor: '#348bfd',
  },
] as const;

export const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 구간 [from, to] 안에서의 진행도. 단계를 겹쳐 쓰기 위한 헬퍼. */
export const phase = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from));

export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export function mixColor(from: string, to: string, t: number) {
  const parse = (hex: string) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = parse(from);
  const [r2, g2, b2] = parse(to);
  return `rgb(${Math.round(lerp(r1, r2, t))} ${Math.round(lerp(g1, g2, t))} ${Math.round(lerp(b1, b2, t))})`;
}

/** 12시 기준 시계 방향 각도로 그리는 도넛 조각. */
export function arcPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
) {
  const point = (r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };
  const large = endDeg - startDeg > 180 ? 1 : 0;
  const [x1, y1] = point(outerR, startDeg);
  const [x2, y2] = point(outerR, endDeg);
  const [x3, y3] = point(innerR, endDeg);
  const [x4, y4] = point(innerR, startDeg);
  return [
    `M ${x1} ${y1}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2}`,
    `L ${x3} ${y3}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${x4} ${y4}`,
    'Z',
  ].join(' ');
}

/** 서버 렌더와 jsdom에는 matchMedia가 없다. 없으면 연출을 켜지 않는 쪽으로 둔다. */
export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * 섹션이 화면을 지나가는 동안의 0~1 진행도.
 *
 * 스크롤 이벤트는 이미 프레임에 맞춰 들어오고 rect 읽기 한 번은 싸다. rAF로 한 번 더 미루면
 * 탭이 가려진 채로 열렸을 때 콜백이 안 돌아 진행도가 0에 멈춘다.
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    const update = () => {
      const rect = element.getBoundingClientRect();
      const scrollable = rect.height - window.innerHeight;
      setProgress(scrollable > 0 ? clamp(-rect.top / scrollable) : 0);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref]);

  return progress;
}
