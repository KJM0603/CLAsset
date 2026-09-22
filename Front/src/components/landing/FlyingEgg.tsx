import { useState, type CSSProperties } from 'react';

import { imageAssets } from '@/assets/imageAssets';
import './FlyingEgg.css';

interface FlyingEggProps {
  /** 알 높이. CSS 길이 문자열. 주지 않으면 스타일시트의 --egg-height를 그대로 쓴다. */
  height?: string;
  /** 제자리 점프의 폭. 1이면 힘껏, 0이면 원점에 정확히 선다 */
  hop?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * 좌우로 폴짝이는 알 한 마리.
 *
 * 상자는 크기가 0이라 원점이 곧 알의 발밑 가운데다. 그래서 바깥에서 주는 좌표와 배율이
 * 발밑을 축으로 걸려 레일 자리에 그대로 앉는다. 비행 좌표는 호출한 쪽이 이 상자의
 * transform으로 넣고, 제자리 점프·스쿼시·그림자는 안쪽에서 CSS로만 돈다. 둘 다 transform이라
 * 한 요소에 얹으면 서로를 덮어쓰므로 층을 나눠 포갰다.
 */
export default function FlyingEgg({
  height,
  hop = 1,
  className = '',
  style,
}: FlyingEggProps) {
  const [broken, setBroken] = useState(false);

  // 알 그림이 없으면 그림자만 떠다니게 되므로 통째로 걷는다.
  if (broken) return null;

  return (
    <div
      className={`flying-egg ${className}`.trim()}
      aria-hidden="true"
      style={
        {
          ...(height ? { '--egg-height': height } : null),
          '--egg-hop': hop,
          ...style,
        } as CSSProperties
      }
    >
      <span className="flying-egg__shadow" />
      <span className="flying-egg__hop">
        <img
          className="flying-egg__body"
          src={imageAssets.charEgg.src}
          width={imageAssets.charEgg.width}
          height={imageAssets.charEgg.height}
          alt=""
          onError={() => setBroken(true)}
        />
      </span>
    </div>
  );
}
