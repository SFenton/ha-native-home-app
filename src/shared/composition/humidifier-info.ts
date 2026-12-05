import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { text } from './slots';

const object = z.strictObject;
const id = identifierSchema;
const title = text(240);

export const HUMIDIFIER_INFO_PROJECTION = 'humidifier-info@1';
export const STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY = 'sh.status-pill-humidifier-info@1';
export const humidifierInfoFields = [
  'output', 'water', 'tank', 'mode', 'display', 'warm', 'humidity', 'temperature', 'mist', 'timer',
] as const;
export type HumidifierInfoField = typeof humidifierInfoFields[number];

export const humidifierInfoBindingSchema = object({
  projection: z.string().pipe(z.literal(HUMIDIFIER_INFO_PROJECTION)),
  sourceId: id,
  info: z.string().pipe(z.enum(humidifierInfoFields)),
});
export const humidifierInfoLabelsSchema = object({
  loading: title,
  unavailable: title,
  tankFault: title.optional(),
  waterFault: title.optional(),
});
export const humidifierInfoPropsSchema = object({
  labels: humidifierInfoLabelsSchema,
  faultFeedback: z.string().pipe(z.literal('shared')).optional(),
});

export interface HumidifierInfoProblem {
  code: 'missing_required';
  at: string;
}

export function humidifierInfoProblems(
  props: z.infer<typeof humidifierInfoPropsSchema>,
): HumidifierInfoProblem[] {
  if (props.faultFeedback === 'shared') return [];
  return (['tankFault', 'waterFault'] as const)
    .filter(key => props.labels[key] === undefined)
    .map(key => ({ code: 'missing_required' as const, at: `/props/labels/${key}` }));
}
