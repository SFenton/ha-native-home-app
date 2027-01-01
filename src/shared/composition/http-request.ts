import { z } from 'zod/v4';
import { operandBase, formFlowOperandBase, confirmationSchema } from './expression';
import { text, textValue } from './slots';
import { shapeSchema } from './pipeline/shape';

export const HTTP_REQUEST_CAPABILITY = 'sh.http-request@1';
export const REMOTE_IMAGE_CAPABILITY = 'sh.remote-image@1';
export const HTTP_REQUEST_ID = /^[a-z][a-z0-9_-]{0,63}$/;
export const httpRequestId = z.string().regex(HTTP_REQUEST_ID);
const paramName = z.string().regex(/^[a-z][A-Za-z0-9_]{0,63}$/);
const params = z.record(paramName, operandBase).refine(value => Object.keys(value).length <= 16);
const object = z.strictObject;
export const httpRequestRef = object({ type: z.literal('http-request'), requestId: httpRequestId, params });
export type HttpRequestRef = z.infer<typeof httpRequestRef>;
export const httpRequestPipeline = httpRequestRef.extend({ timeoutSeconds: z.number().int().min(1).max(30), responseShape: shapeSchema });
export const httpRequestAction = httpRequestRef.extend({
  body: operandBase.optional(), confirmation: confirmationSchema.optional(), feedback: z.literal('policy').optional(),
  refresh: z.array(z.string()).max(8).optional(),
});
export const formFlowHttp = object({ type: z.literal('http-request'), requestId: httpRequestId, body: formFlowOperandBase.optional(), upload: z.literal(true).optional() });
export const remoteImageProps = object({
  image: httpRequestRef, aspect: z.enum(['1:1', '4:3', '3:2', '16:9', 'card']), fit: z.enum(['cover', 'contain']),
  corner: z.enum(['none', 'card']), placeholderSymbol: text(80), refreshSeconds: z.number().int().min(2).max(3600).optional(),
});
export const remoteImageA11y = z.discriminatedUnion('element', [
  object({ element: z.literal('hidden') }), object({ element: z.literal('image'), label: textValue(240, false) }),
]);

/** A published reference is never a URL, header or secret carrier. Literal JSON is not traversed. */
export function httpReferenceURL(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('://') || value.startsWith('//');
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(httpReferenceURL);
  const record = value as Record<string, unknown>;
  if (record.type === 'literal') return httpReferenceURL(record.value);
  return Object.values(record).some(httpReferenceURL);
}
export function httpBindingTarget(target: unknown, field: string): boolean {
  const steps = field.split('/').filter(Boolean), last = steps.at(-1);
  if (last !== 'type' && last !== 'requestId') return false;
  let value = target;
  for (const step of steps.slice(0, -1)) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, step)) return false;
    value = Reflect.get(value, step);
  }
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Reflect.get(value, 'type') === 'http-request');
}
