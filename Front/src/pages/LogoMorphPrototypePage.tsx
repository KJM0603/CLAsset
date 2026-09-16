import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import logoImage from '@/assets/landing/logo-classet.png';
import './LogoMorphPrototypePage.css';

/**
 * 스크롤 연동 로고 모핑 프로토타입. 배치(히어로 안 / 오프닝 섹션)를 정하기 전 확인용이라
 * 랜딩 본문과 섞지 않고 별도 라우트에 둔다. 방향이 정해지면 이 파일은 지운다.
 *
 * 도넛 → C는 임의 path 모핑이 아니라 각도·반지름·색만 보간하면 되므로 GSAP MorphSVG 같은
 * 외부 플러그인이 필요 없다. 아래 각도와 색은 logo-classet.png에서 직접 계측한 값이다.
 */
const LOGO = {
  /** 로고 PNG 좌표계. C의 중심과 바깥 반지름. */
  cx: 314.5,
  cy: 314.5,
  outer: 312.5,
  imageWidth: 2576,
  imageHeight: 630,
  /** PNG에서 글자(LAsset)가 시작하는 x 비율. 이 왼쪽은 잘라내고 C는 SVG로 직접 그린다. */
  lettersClip: 630 / 2576,
} as const;

/** 12시에서 시계 방향 각도. a = 자산 배분 도넛, b = 로고의 C. */
const WEDGES = [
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

const LEGEND = [
  { name: '주식', value: 40, color: '#1b64da' },
  { name: '채권', value: 30, color: '#46b6de' },
  { name: '금', value: 10, color: '#f2c66d' },
  { name: '현금', value: 20, color: '#12a15d' },
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 구간 [from, to] 안에서의 진행도. 단계를 겹쳐 쓰기 위한 헬퍼. */
const phase = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from));

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

function mixColor(from: string, to: string, t: number) {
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
function arcPath(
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

/** 섹션이 화면을 지나가는 동안의 0~1 진행도. */
function useScrollProgress(ref: React.RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    // 스크롤 이벤트는 이미 프레임에 맞춰 들어오고 rect 읽기 한 번은 싸다.
    // rAF로 한 번 더 미루면 탭이 가려진 채로 열렸을 때 콜백이 안 돌아 진행도가 0에 멈춘다.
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

function MorphMark({ t }: { t: number }) {
  // 단계를 조금씩 겹쳐 둔다. 모양이 끝난 뒤 축소가 시작되면 동작이 두 번 끊겨 보인다.
  const shape = easeInOut(phase(t, 0.08, 0.68));
  const letters = phase(t, 0.6, 0.92);
  const shrink = easeInOut(phase(t, 0.4, 1));
  /*
   * 마지막에 직접 그린 C를 원본 로고 이미지로 바꿔 끼운다.
   * 조각 각도를 그 이미지에서 계측했으므로 자리는 그대로고 점토 질감과 음영만 올라온다.
   */
  const swap = phase(t, 0.78, 0.98);

  const innerRatio = lerp(0.68, 0.36, shape);
  // 모서리를 둥글게 보이려고 같은 색 stroke를 두른다. 그만큼 조각이 사방으로 커진다.
  const strokeWidth = lerp(3, 10, shape);
  const innerRadius = LOGO.outer * innerRatio + strokeWidth / 2;
  const outerRadius = LOGO.outer - strokeWidth / 2;
  const angleInset =
    ((strokeWidth / 2 / ((innerRadius + outerRadius) / 2)) * 180) / Math.PI;
  // 지름: 처음엔 화면을 채우고, 끝에서는 헤더 로고만 한 크기로 줄어든다.
  const diameter = lerp(1, 0.23, shrink);
  // C만 가운데 두다가 글자가 나타나면 로고 전체가 가운데 오도록 밀어 준다.
  const ratio = LOGO.imageWidth / LOGO.imageHeight;
  const shiftRatio = lerp((ratio - 1) / 2, 0, letters);

  return (
    <div
      className="morph-mark"
      role="img"
      aria-label={t < 0.5 ? '자산 배분 도넛' : 'CLAsset 로고'}
      style={{
        // 지름 기준값을 CSS에서 받아 화면 크기에 맞춘다.
        ['--diameter' as string]: diameter,
        ['--shift' as string]: shiftRatio,
        ['--ratio' as string]: ratio,
      }}
    >
      <img
        className="morph-mark__layer morph-mark__letters"
        src={logoImage}
        alt=""
        style={{
          opacity: letters,
          transform: `translateX(${lerp(3, 0, letters)}%)`,
          clipPath: `inset(0 0 0 ${LOGO.lettersClip * 100}%)`,
        }}
      />
      <svg
        className="morph-mark__svg"
        viewBox={`0 0 ${LOGO.imageHeight} ${LOGO.imageHeight}`}
        aria-hidden="true"
        style={{ opacity: 1 - swap }}
      >
        {WEDGES.map((wedge, index) => {
          const color = mixColor(wedge.fromColor, wedge.toColor, shape);
          // stroke가 조각을 사방으로 넓히므로 그만큼 각도를 미리 깎아야 틈이 계측값과 맞는다.
          const start = lerp(wedge.from[0], wedge.to[0], shape) + angleInset;
          const end = lerp(wedge.from[1], wedge.to[1], shape) - angleInset;
          return (
            <path
              key={index}
              d={arcPath(
                LOGO.cx,
                LOGO.cy,
                innerRadius,
                outerRadius,
                start,
                end,
              )}
              fill={color}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
      {/* 글자 레이어와 겹치지 않게 원본 이미지의 C 부분만 잘라 SVG 위에 덮는다. */}
      <img
        className="morph-mark__layer morph-mark__logo-c"
        src={logoImage}
        alt=""
        style={{
          opacity: swap,
          clipPath: `inset(0 ${(1 - LOGO.lettersClip) * 100}% 0 0)`,
        }}
      />
    </div>
  );
}

export default function LogoMorphPrototypePage() {
  const stageRef = useRef<HTMLElement | null>(null);
  const scrollT = useScrollProgress(stageRef);
  const [manualT, setManualT] = useState<number | null>(null);
  const t = manualT ?? scrollT;

  const legendOpacity = 1 - phase(t, 0.05, 0.3);
  const captionOpacity = 1 - phase(t, 0, 0.2);
  const taglineOpacity = phase(t, 0.85, 1);

  return (
    <div className="morph-page">
      <section ref={stageRef} className="morph-stage">
        <div className="morph-stage__sticky">
          <MorphMark t={t} />

          <ul className="morph-legend" style={{ opacity: legendOpacity }}>
            {LEGEND.map((item) => (
              <li key={item.name}>
                <span style={{ background: item.color }} aria-hidden="true" />
                {item.name}
                <strong>{item.value}%</strong>
              </li>
            ))}
          </ul>

          <p className="morph-caption" style={{ opacity: captionOpacity }}>
            내 자산 배분
            <span>스크롤해 보세요</span>
          </p>

          <p className="morph-tagline" style={{ opacity: taglineOpacity }}>
            배분을 이해하는 것이 클라셋의 시작입니다
          </p>
        </div>
      </section>

      <section className="morph-after">
        <h1>여기부터 원래 랜딩 내용이 이어집니다</h1>
        <p>
          모핑 구간은 화면 높이의 2.2배를 씁니다. 실제로 넣을 때는 이 길이를
          줄여 헤드라인이 접힘 위에 남도록 조정합니다.
        </p>
        <Link to="/landing-v2">v2 랜딩으로 돌아가기</Link>
      </section>

      {/* 프로토타입 전용 스크러버. 스크롤하지 않고 구간을 확인하려고 둔다. */}
      <div className="morph-scrubber">
        <label>
          t = {t.toFixed(2)}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={t}
            onChange={(event) => setManualT(Number(event.target.value))}
          />
        </label>
        <button type="button" onClick={() => setManualT(null)}>
          스크롤로 되돌리기
        </button>
      </div>
    </div>
  );
}
