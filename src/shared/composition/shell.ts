import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { symbolUnavailable } from './symbol-unavailable';
import { matchesShape, shapeSchema } from './pipeline/shape';
import type { Json } from '../types';

const object = z.strictObject;
const text = (max: number, blank = false) => z.string().max(max).refine(value => blank || Boolean(value.trim()));
const number = z.number().min(-1_000_000).max(1_000_000);
const listItem = shapeSchema.refine(shape => shape.kind !== 'any' && shape.kind !== 'never');

/** An SF Symbol on a choice's option (`sh.choice-icons@1`), the same reference every other slot holds. */
const optionSymbol = object({ type: z.literal('sf-symbol'), name: text(80), rendering: z.literal('canonical'), unavailable: symbolUnavailable });
/**
 * One option of a choice field. `symbol` and `hint` (`sh.choice-icons@1`) are for a segmented choice: the symbol is what a segment draws, the label is
 * what VoiceOver says, and the hint is what VoiceOver says after it.
 */
const choiceOption = object({ id, label: text(80), symbol: optionSymbol.optional(), hint: text(240).optional() });
/** Scene values only. These are not HA state, domain commands, persisted settings, or credentials. */
export const localFieldSchema = z.discriminatedUnion('type', [
  object({ id, type: z.literal('string'), initial: text(16384, true), maxLength: z.number().int().min(1).max(16384) }),
  object({ id, type: z.literal('boolean'), initial: z.boolean() }),
  object({ id, type: z.literal('number'), initial: number, minimum: number, maximum: number, step: z.number().min(0.000001).max(1000000) }),
  object({ id, type: z.literal('choice'), initial: id, options: z.array(choiceOption).min(2).max(12) }),
  object({ id, type: z.literal('list'), item: listItem, maxItems: z.number().int().min(1).max(256), initial: z.array(z.json()).length(0) }),
]);
export const localValueSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('string'), value: text(16384, true) }),
  object({ type: z.literal('boolean'), value: z.boolean() }),
  object({ type: z.literal('number'), value: number }),
]);
export type LocalField = z.infer<typeof localFieldSchema>;
export type LocalValue = z.infer<typeof localValueSchema>;
export type LocalListValue = { type: 'list'; value: Json[] };
export type RuntimeLocalValue = LocalValue | LocalListValue;
export function runtimeLocalValue(value: Json | undefined): RuntimeLocalValue | undefined {
  if (Array.isArray(value)) return { type: 'list', value };
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return { type: typeof value, value } as LocalValue;
  return undefined;
}

export function acceptsLocalValue(field: LocalField, value: RuntimeLocalValue): boolean {
  switch (field.type) {
    case 'list': return value.type === 'list' && value.value.length <= field.maxItems && value.value.every(item => matchesShape(item, field.item));
    case 'string': return value.type === 'string' && value.value.length <= field.maxLength;
    case 'boolean': return value.type === 'boolean';
    case 'choice': return value.type === 'string' && field.options.some(option => option.id === value.value);
    case 'number': {
      if (value.type !== 'number' || !Number.isFinite(value.value) || field.minimum > field.maximum || field.step <= 0 ||
          value.value < field.minimum || value.value > field.maximum) return false;
      const steps = (value.value - field.minimum) / field.step;
      return Number.isFinite(steps) && Math.abs(steps - Math.round(steps)) <= 0.000001;
    }
  }
}
export function initialLocalValue(field: LocalField): RuntimeLocalValue {
  switch (field.type) {
    case 'string': case 'choice': return { type: 'string', value: field.initial };
    case 'boolean': return { type: 'boolean', value: field.initial };
    case 'number': return { type: 'number', value: field.initial };
    case 'list': return { type: 'list', value: [] };
  }
}
