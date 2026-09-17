import type { ReactNode } from 'react';
import { Cell, Pie, PieChart } from 'recharts';
import { chartRestColor } from './chartColors';

export interface DonutSegment {
  label: string;
  value: number;
  /** CSS 색 문자열. 자산군은 chartColors의 토큰 변수를 쓴다. */
  color: string;
}

interface DonutChartProps {
  segments: DonutSegment[];
  /** 가득 찬 상태의 합계. 합이 이보다 작으면 나머지를 회색으로 채운다. 기본 100 */
  total?: number;
  /** 지름(px). 디자인 시스템 기본 160 */
  size?: number;
  /** 링 두께(px) */
  thickness?: number;
  /** 스크린 리더가 읽을 요약. 옆 텍스트가 같은 정보를 주는 장식 도넛이면 생략한다. */
  label?: string;
  /** 가운데 구멍에 표시할 내용 */
  children?: ReactNode;
  className?: string;
}

const REST_LABEL = '나머지';

/**
 * 자산 배분 비중을 보여 주는 도넛. 12시 방향에서 시계 방향으로 채운다.
 * 합이 total을 넘으면 Recharts가 비율대로 정규화하므로 별도 축소 계산이 없다.
 */
export default function DonutChart({
  segments,
  total = 100,
  size = 160,
  thickness = 20,
  label,
  children,
  className = '',
}: DonutChartProps) {
  const filled = segments.filter((segment) => segment.value > 0);
  const sum = filled.reduce((acc, segment) => acc + segment.value, 0);
  const data =
    sum < total
      ? [
          ...filled,
          { label: REST_LABEL, value: total - sum, color: chartRestColor },
        ]
      : filled;
  const radius = size / 2;

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {/*
        Recharts는 accessibilityLayer를 꺼도 조각 그룹에 tabindex="0"을 붙이고, Pie에 tabIndex를
        내려도 무시한다. 그대로 두면 클릭할 때 브라우저 기본 테두리가 뜨고, 위에서 aria-hidden으로
        감춘 영역 안에 초점 받는 요소가 남는 문제도 생긴다. inert로 통째로 빼고, inert가 없는
        브라우저를 위해 테두리도 지운다.
      */}
      <div inert aria-hidden="true" className="[&_*:focus]:outline-none">
        <PieChart
          width={size}
          height={size}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          accessibilityLayer={false}
        >
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius={radius - thickness}
            outerRadius={radius}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            isAnimationActive={false}
          >
            {data.map((segment, index) => (
              // 순서가 곧 조각의 정체성이라 라벨이 겹쳐도 index key가 맞다.
              <Cell key={index} fill={segment.color} />
            ))}
          </Pie>
        </PieChart>
      </div>
      {children && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}
