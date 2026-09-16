/** 수익률·낙폭은 부호를 함께 읽어야 해서 유니코드 마이너스로 표기한다. */
export function percent(value: number) {
  if (value === 0) return '0.0%';
  return `${value > 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(1)}%`;
}

/** 기여는 수익률이 아니라 포트폴리오 수익률에 더해진 몫이라 %p로 읽는다. */
export function percentPoint(value: number) {
  if (value === 0) return '0.0%p';
  return `${value > 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(1)}%p`;
}

export function manwon(value: number) {
  const amount = value / 10_000;
  return `${new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 1,
  }).format(amount)}만원`;
}

export function dottedDate(value: string) {
  return value.replaceAll('-', '.');
}

/** 상승은 붉게, 하락은 파랗게 읽는 국내 시장 관행을 따른다. */
export function valueTone(value: number) {
  return value > 0
    ? 'text-error-text'
    : value < 0
      ? 'text-primary-hover'
      : 'text-text-2';
}
