import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { label, text } from './slots';

const object = z.strictObject;
const title = text(240);

export const HUMIDIFIER_CHOICE_PROJECTION = 'humidifier-choice@1';
export const HUMIDIFIER_CHOICE_CAPABILITY = 'sh.bound-humidifier-choice@1';
export const humidifierChoiceCommands = ['mode', 'presets', 'warm'] as const;
export type HumidifierChoiceCommand = typeof humidifierChoiceCommands[number];
export const humidifierChoiceValues = {
  mode: ['Manual', 'Target Humidity', 'Sleep'],
  presets: Array.from({ length: 9 }, (_, index) => String(index + 1)),
  warm: ['0', '1', '2', '3'],
} satisfies Record<HumidifierChoiceCommand, readonly string[]>;

export const humidifierChoiceBindingSchema = object({
  projection: z.string().pipe(z.literal(HUMIDIFIER_CHOICE_PROJECTION)),
  sourceId: identifierSchema,
  command: z.string().pipe(z.enum(humidifierChoiceCommands)),
});
export const humidifierChoiceOptionSchema = object({ value: text(80), label });
export const humidifierChoicePropsSchema = object({
  kind: z.string().pipe(z.literal('choice')),
  options: z.array(humidifierChoiceOptionSchema).min(1).max(9),
  labels: object({
    loading: title, unavailable: title, failed: title, footnote: text(2000, true).optional(),
    tankFault: title.optional(), waterFault: title.optional(),
  }),
  faultFeedback: z.string().pipe(z.literal('shared')).optional(),
});
