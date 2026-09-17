import type { CSSProperties } from 'react';

import logoImage from '@/assets/landing/logo-classet.png';
import {
  arcPath,
  LOGO,
  LOGO_RATIO,
  WEDGES,
  lerp,
  mixColor,
} from '@/components/landing/morphGeometry';
import './LogoMorph.css';

interface LogoMorphProps {
  /** 0 = 자산 배분 도넛, 1 = 로고의 C */
  shape: number;
  /** 로고 글자(LAsset)가 나타나는 정도 */
  letters: number;
  /** 직접 그린 C를 원본 로고 이미지로 바꾸는 정도 */
  swap: number;
  /** C의 지름. CSS 길이 문자열 */
  size: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * 자산 배분 도넛과 CLAsset 로고 사이의 한 프레임을 그린다.
 *
 * 상자 크기는 로고 전체(지름 × 4.09)이고 C는 그 왼쪽 정사각형에 들어간다. 글자는 같은 로고
 * 이미지를 C 오른쪽부터 잘라 붙이므로 배율만 맞으면 위치가 저절로 맞는다. 위치는 호출한 쪽이
 * 정한다. C 중심에 맞추려면 지름에 C_CENTER_RATIO를 곱한 만큼 왼쪽으로 옮기면 된다.
 */
export default function LogoMorph({
  shape,
  letters,
  swap,
  size,
  className = '',
  style,
}: LogoMorphProps) {
  const innerRatio = lerp(0.68, 0.36, shape);
  // 모서리를 둥글게 보이려고 같은 색 stroke를 두른다. 그만큼 조각이 사방으로 커진다.
  const strokeWidth = lerp(3, 10, shape);
  const innerRadius = LOGO.outer * innerRatio + strokeWidth / 2;
  const outerRadius = LOGO.outer - strokeWidth / 2;
  const angleInset =
    ((strokeWidth / 2 / ((innerRadius + outerRadius) / 2)) * 180) / Math.PI;

  return (
    <div
      className={`logo-morph ${className}`.trim()}
      style={
        {
          '--logo-morph-size': size,
          '--logo-morph-ratio': LOGO_RATIO,
          ...style,
        } as CSSProperties
      }
    >
      <img
        className="logo-morph__layer logo-morph__letters"
        src={logoImage}
        alt=""
        style={{
          opacity: letters,
          transform: `translateX(${lerp(3, 0, letters)}%)`,
          clipPath: `inset(0 0 0 ${LOGO.lettersClip * 100}%)`,
        }}
      />
      <svg
        className="logo-morph__svg"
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
        className="logo-morph__layer logo-morph__cap"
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
