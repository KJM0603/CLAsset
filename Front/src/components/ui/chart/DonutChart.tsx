import type { ReactNode } from 'react';
import type { ApexOptions } from 'apexcharts';
// 테스트에서 이 경로만 스텁으로 바꾼다(vite.config.ts). jsdom은 ApexCharts를 그릴 수 없다.
import ApexChart from '@/components/ui/chart/ApexChart';
import { chartRestColor, resolveColor } from './chartColors';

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
 * ApexCharts는 반지름을 min(폭, 높이) / 2.05로 잡아 상자보다 조금 작게 그린다.
 * 그만큼 되돌려야 size가 곧 지름이 된다. 배율은 가운데를 기준으로 걸리므로 위치는 그대로다.
 */
const FILL_BOX_SCALE = 2.05 / 2;

/**
 * 자산 배분 비중을 보여 주는 도넛. 12시 방향에서 시계 방향으로 채운다.
 * 합이 total을 넘으면 ApexCharts가 비율대로 정규화하므로 별도 축소 계산이 없다.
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

  const options: ApexOptions = {
    chart: {
      type: 'donut',
      width: size,
      height: size,
      animations: { enabled: false },
      /*
       * 여백을 없애는 설정이지만 도넛에서는 두 가지를 더 한다. 반지름 계산에서 그림자 몫
       * (chart.dropShadow.blur 기본 4px)을 빼지 않고, 조각마다 붙는 비율 라벨도 끈다.
       */
      sparkline: { enabled: true },
    },
    series: data.map((segment) => segment.value),
    labels: data.map((segment) => segment.label),
    // ApexCharts는 색을 JS에서 계산하므로 토큰 문자열을 그대로 받지 못한다.
    colors: data.map((segment) => resolveColor(segment.color)),
    // 기본값은 흰 테두리 2px이다. 조각 사이가 벌어지고 반지름도 함께 줄어든다.
    stroke: { width: 0 },
    // 비중은 옆의 목록이 읽어 준다. 범례 모듈을 들여오는 화면이 생겨도 도넛은 그대로 둔다.
    legend: { show: false },
    tooltip: { enabled: false },
    // 가리키거나 눌러도 반응하지 않는다. 밝아지는 효과와 테두리는 끄는 곳이 서로 다르다.
    states: {
      hover: { filter: { type: 'none' } },
      active: { filter: { type: 'none' } },
    },
    plotOptions: {
      pie: {
        customScale: FILL_BOX_SCALE,
        expandOnClick: false,
        hoverOutline: { show: false },
        donut: {
          // ApexCharts가 이 값을 parseInt로 읽어 소수점을 버린다. 늘 작아지는 대신 가까운
          // 쪽으로 붙여 둔다. 두께가 지름의 정수 퍼센트로 떨어지지 않으면 0.5%까지 어긋난다.
          size: `${Math.round((1 - (2 * thickness) / size) * 100)}%`,
          labels: { show: false },
        },
      },
    },
  };

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {/*
        ApexCharts는 svg에 tabindex="0"을 붙인다. 그대로 두면 클릭할 때 브라우저 기본 테두리가
        뜨고, 위에서 aria-hidden으로 감춘 영역 안에 초점 받는 요소가 남는 문제도 생긴다.
        inert로 통째로 빼고, inert가 없는 브라우저를 위해 테두리도 지운다.
      */}
      <div
        inert
        aria-hidden="true"
        className="h-full w-full [&_*:focus]:outline-none"
      >
        {/* 크기가 0인 상자에서는 차트를 만들지 않는다. 지름을 그대로 물려준다. */}
        <ApexChart options={options} className="h-full w-full" />
      </div>
      {children && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}
