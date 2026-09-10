import { isValidDate } from './rehearsalForm';

export const QUICK_PERIOD_YEARS = [1, 5, 10] as const;

export function addCalendarYears(value: string, years: number) {
  if (!isValidDate(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const targetYear = year + years;
  const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return [
    targetYear.toString().padStart(4, '0'),
    month.toString().padStart(2, '0'),
    Math.min(day, lastDay).toString().padStart(2, '0'),
  ].join('-');
}
