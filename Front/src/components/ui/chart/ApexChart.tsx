import { useEffect, useRef } from 'react';
import ApexCharts from 'apexcharts/core';
import type { ApexOptions } from 'apexcharts';
// 필요한 차트 종류와 기능만 들여온다. 풀 번들은 범례·툴바·내보내기까지 함께 온다.
import 'apexcharts/line';
import 'apexcharts/donut';
import 'apexcharts/features/annotations';
// 확대·이동은 toolbar 모듈에만 있다. 아이콘 바는 옵션에서 끈다.
import 'apexcharts/features/toolbar';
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
  const optionsRef = useRef(options);
  const lastOptionsRef = useRef('');

  useEffect(() => {
    optionsRef.current = options;
    const chart = chartRef.current;
    // 아직 만들지 않았으면 아래 효과가 이 최신 옵션으로 만든다.
    if (!chart) return;
    const serialized = JSON.stringify(options);
    if (serialized === lastOptionsRef.current) return;
    lastOptionsRef.current = serialized;
    void chart.updateOptions(options, false, false);
  }, [options]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // 크기가 0인 동안 만들면 0×0 svg를 그리고 스스로 회복하지 않는다.
    const create = () => {
      if (chartRef.current) return;
      if (host.clientWidth === 0 || host.clientHeight === 0) return;
      lastOptionsRef.current = JSON.stringify(optionsRef.current);
      const chart = new ApexCharts(host, optionsRef.current);
      chartRef.current = chart;
      void chart.render();
    };
    create();
    // 아직 크기가 없었다면 잡히는 순간 만든다.
    const observer = new ResizeObserver(create);
    observer.observe(host);
    return () => {
      observer.disconnect();
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, []);

  return (
    <div className={className}>
      {/* ApexCharts는 '100%' 높이를 부모 크기로 계산한다. 크기가 정해진 상자를 부모로 둔다. */}
      <div ref={hostRef} className="h-full w-full" />
    </div>
  );
}
