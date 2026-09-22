import { useState } from 'react';
// 테스트에서 이 경로만 스텁으로 바꾼다(vite.config.ts). jsdom은 ApexCharts를 그릴 수 없다.
import ApexChart from '@/components/ui/chart/ApexChart';
import {
  buildValueChartOptions,
  type ValueInterval,
  type ValueMarker,
  type ValuePoint,
  type ValueZoomWindow,
} from './valueChartOptions';

export type { ValueInterval, ValueMarker, ValuePoint };

interface ValueLineChartProps {
  points: ValuePoint[];
  /** 시작 금액처럼 늘 보여야 하는 기준선. 축 범위에 포함된다. */
  baseline?: number;
  /** 같은 기간에 점선으로 겹쳐 그릴 비교 계열 */
  overlay?: { label: string; points: ValuePoint[] };
  /** 음영으로 표시할 구간. 순서대로 1부터 번호를 붙인다. */
  intervals?: ValueInterval[];
  /** 세로 점선 마커. 축 범위 밖은 그리지 않는다. */
  markers?: ValueMarker[];
  /** 마우스나 방향키로 가리킨 지점이 바뀔 때. 상호작용이 끝나도 호출하지 않는다. */
  onActiveChange?: (point: ValuePoint) => void;
  /** 휠과 드래그로 x축을 확대할 수 있게 한다. 손가락으로 쓰는 기기에서는 켜지 않는다. */
  zoomable?: boolean;
  /** 스크린 리더가 읽을 요약 */
  label: string;
  seriesLabel?: string;
  /** 크기는 항상 CSS로 준다. 기본은 와이어프레임 비율 760:288 */
  className?: string;
  formatValue?: (value: number) => string;
  formatDate?: (date: string) => string;
}

const defaultFormatValue = (value: number) =>
  `${new Intl.NumberFormat('ko-KR').format(value)}원`;
const defaultFormatDate = (date: string) => date.replaceAll('-', '.');

/**
 * 일별 평가금액 면 그래프. 기준선과 비교 계열은 날짜로 합쳐 같은 축에 그린다.
 */
export default function ValueLineChart({
  points,
  baseline,
  overlay,
  intervals = [],
  markers = [],
  onActiveChange,
  zoomable = false,
  label,
  seriesLabel = '내 전략',
  className = 'aspect-[760/288]',
  formatValue = defaultFormatValue,
  formatDate = defaultFormatDate,
}: ValueLineChartProps) {
  // 데이터가 바뀌면 이전 확대 구간은 가리키는 곳이 없다. 어느 데이터의 구간인지 함께 담아 둔다.
  const [zoom, setZoom] = useState<{
    points: ValuePoint[];
    window: ValueZoomWindow | null;
  }>({ points, window: null });
  const zoomWindow = zoom.points === points ? zoom.window : null;

  // 드래그 확대는 막을 수 없으므로 손가락으로 쓰는 기기에서는 확대를 통째로 끈다.
  const canZoom =
    zoomable &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const options = buildValueChartOptions({
    points,
    baseline,
    overlay,
    intervals,
    dateMarkers: markers,
    seriesLabel,
    formatValue,
    formatDate,
    onActive: onActiveChange,
    zoomable: canZoom,
    onZoom: (window) => setZoom({ points, window }),
  });

  // 확대 중이면 보이는 구간의 양 끝을 적는다.
  const firstDate = points[zoomWindow?.from ?? 0]?.date;
  const lastDate = points[zoomWindow?.to ?? points.length - 1]?.date;

  return (
    <figure aria-label={label} className={`relative m-0 w-full ${className}`}>
      {/* ApexCharts는 자기 높이를 min-height로 걸어 둔다. 높이를 확정해 주면 비율이 흔들리지 않는다. */}
      {/* 확대한 뒤에는 드래그로 좌우로 움직일 수 있다. 전체를 보고 있을 땐 움직일 곳이 없다. */}
      <ApexChart
        options={options}
        className={`absolute inset-x-0 top-0 bottom-6 ${
          canZoom && zoomWindow ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      />
      {/* 축 라벨은 가운데 정렬이라 양 끝 날짜가 잘린다. 날짜는 여기서 적는다. */}
      {firstDate && lastDate && (
        <div className="absolute inset-x-0 bottom-0 flex h-6 items-center justify-between px-2 text-caption text-text-4">
          <span>{formatDate(firstDate)}</span>
          <span>{formatDate(lastDate)}</span>
        </div>
      )}
    </figure>
  );
}
