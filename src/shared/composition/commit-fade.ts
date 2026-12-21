import type { CommitPolicy } from './continuous-commit';

export const LIGHT_FADE_SECONDS = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

export function recommendedLightFade(policy?: CommitPolicy): number {
  if (!policy || policy === 'release') return LIGHT_FADE_SECONDS;
  if (policy.mode === 'live') return clamp(round1((policy.intervalMs + 100) / 1000), 0.4, 2);
  return clamp(round1(policy.quietMs / 1000), 0.4, 1);
}

export function transitionField(call?: { data?: unknown }): { present: false } | { present: true; literal: number } | { present: true; literal: undefined } {
  const data = call?.data;
  if (!data || typeof data !== 'object' || !('type' in data) || data.type !== 'object' || !('fields' in data)) return { present: false };
  const fields = data.fields;
  if (!fields || typeof fields !== 'object' || !Object.hasOwn(fields, 'transition')) return { present: false };
  const transition = Reflect.get(fields, 'transition');
  const literal = transition && typeof transition === 'object' && 'type' in transition && transition.type === 'literal' && 'value' in transition && typeof transition.value === 'number' ? transition.value : undefined;
  return { present: true, literal };
}
