import type { ApexOptions } from 'apexcharts';

/**
 * 스텁 차트가 마지막으로 받은 옵션. 직렬화로는 확인할 수 없는 콜백까지 들어 있다.
 * 컴포넌트 파일과 떼어 두면 스텁이 컴포넌트만 내보낼 수 있다.
 */
export const chartProbe: { options: ApexOptions | null } = { options: null };
