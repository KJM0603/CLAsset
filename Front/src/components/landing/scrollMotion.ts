/*
 * 스크롤 연출에 쓰는 보간 유틸. 랜딩의 모션은 전부 손으로 만들기 때문에 라이브러리 대신
 * 이 몇 줄을 돌려 쓴다. 상태를 갖지 않는 순수 함수라 훅 안에서 프레임마다 불러도 된다.
 */

export const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 구간 [from, to] 안에서의 진행도. 단계를 겹쳐 쓰기 위한 헬퍼. */
export const phase = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from));

export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** 서버 렌더와 jsdom에는 matchMedia가 없다. 없으면 연출을 켜지 않는 쪽으로 둔다. */
export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
