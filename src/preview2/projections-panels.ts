import type { NativeForecast } from '../shared/native-state';
import { titleCase } from '../shared/composition/pipeline/text';

export const degreeText = (value: number | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const rounded = Math.round(value);
  return rounded >= -(2 ** 63) && rounded < 2 ** 63 ? `${rounded}°` : undefined;
};
export const unitWithoutDegree = (unit: string | undefined, fallback = 'F') => unit?.trim() ? unit.replaceAll('°', '') : fallback;
export function hourLabel(hour: NativeForecast, index: number, formatter: Intl.DateTimeFormat): string {
  if (index === 0) return 'Now';
  const timestamp = Date.parse(hour.datetime);
  return Number.isFinite(timestamp) ? formatter.format(timestamp) : `${index}h`;
}

export function conditionHour(hour: NativeForecast, time: string, unit: string) {
  const symbol = 'cloud.fill';
  const degrees = degreeText(hour.temperature);
  const condition = hour.condition ? titleCase(hour.condition.replace(/[-_]/g, ' ')) : 'Weather Unavailable';
  return { time, symbol, temperature: degrees ?? '--', spoken: `${time} ${condition} ${degrees ? degrees + unit : '--'}` };
}
