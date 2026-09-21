import { useEffect, useRef } from 'react';
import ApexCharts from 'apexcharts/core';
import type { ApexOptions } from 'apexcharts';
// 필요한 차트 종류와 기능만 들여온다. 풀 번들은 범례·툴바·내보내기까지 함께 온다.
import 'apexcharts/line';
import 'apexcharts/features/annotations';
import 'apexcharts/features/keyboard';
import 'apexcharts/dist/apexcharts.css';

interface ApexChartProps {
  options: ApexOptions;
  className?: string;
}

/**
 * ApexCharts를 감싸는 최소 래퍼.
 *
 * 옵션은 데이터가 실제로 바뀔 때만 다시 넘긴다. 부모가 가리킨 지점을 상태로 들고 있는 화면은
 * 마우스가 움직일 때마다 렌더되는데, 그때마다 updateOptions를 부르면 다시 그리기가 끝나지 않는다.
 * 직렬화에서 함수는 빠지므로 비교 대상은 데이터·색·라벨뿐이다.
 */
export default function ApexChart({ options, className }: ApexChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ApexCharts | null>(null);
  const lastOptionsRef = useRef('');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const serialized = JSON.stringify(options);
    if (!chartRef.current) {
      lastOptionsRef.current = serialized;
      chartRef.current = new ApexCharts(host, options);
      void chartRef.current.render();
      return;
    }
    if (serialized === lastOptionsRef.current) return;
    lastOptionsRef.current = serialized;
    void chartRef.current.updateOptions(options, false, false);
  }, [options]);

  useEffect(
    () => () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    },
    [],
  );

  return <div ref={hostRef} className={className} />;
}
