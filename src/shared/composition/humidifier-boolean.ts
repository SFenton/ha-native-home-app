import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { text } from './slots';

const object = z.strictObject;
const id = identifierSchema;
const title = text(240);

export const HUMIDIFIER_BOOLEAN_CAPABILITY = 'sh.bound-humidifier-boolean@1';
export const BOUND_HUMIDIFIER_SCHEDULING_CAPABILITY = 'sh.bound-humidifier-scheduling@1';
export const humidifierBooleanCommandSchema = z.string().pipe(z.enum(['power', 'display', 'scheduling']));
export type HumidifierBooleanCommand = z.infer<typeof humidifierBooleanCommandSchema>;

export const humidifierBooleanBindingSchema = object({
  projection: z.string().pipe(z.literal('humidifier-boolean@1')),
  sourceId: id,
  command: humidifierBooleanCommandSchema,
});
export const humidifierBooleanLabelsSchema = object({
  loading: title,
  unavailable: title,
  failed: title,
  tankFault: title.optional(),
  waterFault: title.optional(),
  on: title.optional(),
  off: title.optional(),
});
export const humidifierBooleanPropsSchema = object({
  kind: z.string().pipe(z.literal('toggle')),
  labels: humidifierBooleanLabelsSchema,
  presentation: object({ type: z.string().pipe(z.literal('capsule')) }).optional(),
  faultFeedback: z.string().pipe(z.literal('shared')).optional(),
});

export interface HumidifierBooleanProblem {
  code: 'missing_required' | 'unknown_field' | 'invalid_combination';
  at: string;
}

export function humidifierBooleanProblems(
  command: HumidifierBooleanCommand,
  props: z.infer<typeof humidifierBooleanPropsSchema>,
  icon: unknown,
): HumidifierBooleanProblem[] {
  const problems: HumidifierBooleanProblem[] = [];
  const capsule = props.presentation?.type === 'capsule';
  const powerCapsule = command === 'power' && capsule;
  if (capsule && command !== 'power')
    problems.push({ code: 'invalid_combination', at: '/props/presentation/type' });
  if (capsule) {
    if (icon !== undefined) problems.push({ code: 'unknown_field', at: '/icon' });
  } else if (icon === undefined) {
    problems.push({ code: 'missing_required', at: '/icon' });
  }
  for (const key of ['on', 'off'] as const) {
    if (powerCapsule && props.labels[key] === undefined)
      problems.push({ code: 'missing_required', at: `/props/labels/${key}` });
    else if (!powerCapsule && props.labels[key] !== undefined)
      problems.push({ code: 'unknown_field', at: `/props/labels/${key}` });
  }
  if (props.faultFeedback !== 'shared') {
    for (const key of ['tankFault', 'waterFault'] as const) {
      if (props.labels[key] === undefined)
        problems.push({ code: 'missing_required', at: `/props/labels/${key}` });
    }
  }
  return problems;
}
