import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { text } from './slots';

export const HUMIDIFIER_TIMER_PROJECTION = 'humidifier-timer@1';
export const HUMIDIFIER_TIMER_CAPABILITY = 'sh.bound-humidifier-timer@1';

export const humidifierTimerBindingSchema = z.strictObject({
  projection: z.string().pipe(z.literal(HUMIDIFIER_TIMER_PROJECTION)),
  sourceId: identifierSchema,
  command: z.string().pipe(z.literal('timer')),
});

const copy = text(240);
export const humidifierTimerPropsSchema = z.strictObject({
  kind: z.literal('stepper'),
  labels: z.strictObject({
    loading: copy, unavailable: copy, failed: copy, off: copy,
    tankFault: copy.optional(), waterFault: copy.optional(),
  }),
  faultFeedback: z.string().pipe(z.literal('shared')).optional(),
});
