import { useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';

import LogoMorph from '@/components/landing/LogoMorph';
import {
  LOGO_RATIO,
  easeInOut,
  lerp,
  phase,
  useScrollProgress,
} from '@/components/landing/morphGeometry';
import './LogoMorphPrototypePage.css';

/**
 * 스크롤 연동 로고 모핑 프로토타입. 타이밍을 눈으로 맞춰 보려고 스크러버를 달아 둔 확인용
 * 화면이다. 랜딩 히어로에 붙인 연출이 확정되면 이 파일은 지운다.
 */
const LEGEND = [
  { name: '주식', value: 40, color: '#1b64da' },
  { name: '채권', value: 30, color: '#46b6de' },
  { name: '금', value: 10, color: '#f2c66d' },
  { name: '현금', value: 20, color: '#12a15d' },
] as const;

/** 지름 기준값. CSS에서도 같은 식을 쓰므로 한 곳에 둔다. */
const BASE = 'min(62vw, 30rem)';

function MorphMark({ t }: { t: number }) {
  // 단계를 조금씩 겹쳐 둔다. 모양이 끝난 뒤 축소가 시작되면 동작이 두 번 끊겨 보인다.
  const shape = easeInOut(phase(t, 0.08, 0.68));
  const letters = phase(t, 0.6, 0.92);
  const shrink = easeInOut(phase(t, 0.4, 1));
  const swap = phase(t, 0.78, 0.98);

  // 지름: 처음엔 화면을 채우고, 끝에서는 헤더 로고만 한 크기로 줄어든다.
  const diameter = lerp(1, 0.23, shrink);
  // C만 가운데 두다가 글자가 나타나면 로고 전체가 가운데 오도록 밀어 준다.
  const shiftRatio = lerp((LOGO_RATIO - 1) / 2, 0, letters);

  return (
    <div
      className="morph-mark"
      role="img"
      aria-label={t < 0.5 ? '자산 배분 도넛' : 'CLAsset 로고'}
      style={
        {
          transform: `translateX(calc(${BASE} * ${diameter} * ${shiftRatio}))`,
        } as CSSProperties
      }
    >
      <LogoMorph
        shape={shape}
        letters={letters}
        swap={swap}
        size={`calc(${BASE} * ${diameter})`}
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
          이 화면은 타이밍 확인용입니다. 실제 연출은 /landing-v2 히어로에 들어가
          있습니다.
        </p>
        <Link to="/landing-v2">v2 랜딩으로 가기</Link>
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
