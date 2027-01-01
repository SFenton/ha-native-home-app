export interface NumberRange { min: number; max: number; step: number }
export function isValidSteppedRange(range: NumberRange): boolean {
  const { min, max, step } = range;
  if (![min, max, step].every(Number.isFinite) || Math.abs(min) > 1e6 || Math.abs(max) > 1e6 || step < 1e-6 || min >= max) return false;
  const steps = (max - min) / step;
  return Number.isFinite(steps) && steps <= 10_000 && Math.abs(steps - Math.round(steps)) <= 1e-6 * Math.max(1, Math.abs(steps));
}
const decimals = (value: number) => Math.min(6, (value.toString().split('e-')[1] ? Number(value.toString().split('e-')[1]) : value.toString().split('.')[1]?.length ?? 0));
export const gridValue = (range: NumberRange, index: number): number => Number((range.min + index * range.step).toFixed(Math.max(decimals(range.min), decimals(range.step))));
export const gridIndex = (range: NumberRange, value: number): number => Math.max(0, Math.min(Math.round((range.max - range.min) / range.step), Math.round((value - range.min) / range.step)));
export const onGrid = (range: NumberRange, value: number): boolean => Number.isFinite(value) && value >= range.min && value <= range.max && Math.abs((value - range.min) / range.step - Math.round((value - range.min) / range.step)) <= 1e-6;
