import { useEffect } from 'react';
import type { ApexOptions } from 'apexcharts';
import { chartProbe } from './chartProbe';

/**
 * jsdom에는 SVG 측정 API가 없어 ApexCharts가 렌더와 정리 과정에서 터진다(getScreenCTM).
 * 테스트에서는 차트를 그리지 않고 옵션만 남겨 둔다. 옵션 조립 자체는 단위 테스트로 검증한다.
 */
export default function ApexChart({
  options,
  className,
}: {
  options: ApexOptions;
  className?: string;
}) {
  useEffect(() => {
    chartProbe.options = options;
  }, [options]);

  return (
    <div
      data-testid="apex-chart"
      data-options={JSON.stringify(options)}
      className={className}
    />
  );
}
