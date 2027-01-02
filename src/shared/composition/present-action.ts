import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { operandBase, parameterName } from './expression';
import { shapeSchema, type Shape } from './pipeline/shape';
import type { Json } from '../types';

const object = z.strictObject;
const json = z.json();
export const presentParameterSchema = object({
  type: z.enum(['string','number','boolean','entity-id','record','list']), label: z.string().max(240).optional(),
  optional: z.literal(true).optional(), default: json.optional(), sample: json.optional(), shape: shapeSchema.optional(),
});
export type PresentParameter = z.infer<typeof presentParameterSchema>;
export const presentParametersSchema = z.record(parameterName,presentParameterSchema);
export const presentActionSchema = ({ allowReplace = true }: { allowReplace?: boolean } = {}) => object({
  type: z.literal('present'), modalId: identifierSchema, arguments: z.record(parameterName,operandBase),
  ifPresented: allowReplace ? z.enum(['reject','replace']) : z.literal('reject'),
});
export function parameterShape(parameter: PresentParameter): Shape {
  if (parameter.shape) return parameter.shape;
  if (parameter.type === 'entity-id') return { kind:'string',format:'entity-id' };
  if (parameter.type === 'record') return { kind:'object',fields:{} };
  if (parameter.type === 'list') return { kind:'array',of:{kind:'any'} };
  return { kind:parameter.type };
}
export function fitsParameter(value: Json, parameter: PresentParameter): boolean {
  if (parameter.type === 'string') return typeof value === 'string' && [...value].length <= 2000;
  if (parameter.type === 'entity-id') return typeof value === 'string' && /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value);
  if (parameter.type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (parameter.type === 'boolean') return typeof value === 'boolean';
  if (parameter.type === 'record' && (typeof value !== 'object' || value === null || Array.isArray(value))) return false;
  if (parameter.type === 'list' && !Array.isArray(value)) return false;
  if (new TextEncoder().encode(JSON.stringify(value)).length > 8192) return false;
  return fitsShape(value,parameter.shape);
}
function fitsShape(value: Json, shape?: Shape): boolean {
  if (!shape || shape.kind === 'any') return true;
  switch (shape.kind) {
    case 'never': return false;
    case 'null': return value === null;
    case 'boolean': return typeof value === 'boolean';
    case 'number': return typeof value === 'number' && Number.isFinite(value) && (!shape.integer || Number.isInteger(value));
    case 'string': return typeof value === 'string' && (!shape.enum || shape.enum.includes(value)) && (shape.format !== 'entity-id' || /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(value));
    case 'array': return Array.isArray(value) && value.every(item => fitsShape(item,shape.of));
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.entries(shape.fields).every(([key,field]) => !Object.hasOwn(value,key) ? Boolean(field.optional) : fitsShape(value[key],field.shape));
    case 'union': return shape.of.some(member => fitsShape(value,member));
  }
}
export function parameterDefaults(parameters: Record<string,PresentParameter> = {}): Record<string,Json> {
  return Object.fromEntries(Object.entries(parameters).filter(([,parameter]) => parameter.default !== undefined).map(([name,parameter]) => [name,parameter.default!]));
}
export function parameterProblems(parameters: Record<string,PresentParameter>, at: string): { code: 'invalid_combination' | 'invalid_value' | 'limit_exceeded'; pointer: string }[] {
  const problems: { code: 'invalid_combination' | 'invalid_value' | 'limit_exceeded'; pointer:string }[] = [];
  if (Object.keys(parameters).length > 16) problems.push({ code:'limit_exceeded',pointer:at });
  for (const [name,parameter] of Object.entries(parameters)) {
    const own = `${at}/${name}`, complex = parameter.type === 'record' || parameter.type === 'list';
    if (parameter.default !== undefined && parameter.optional) problems.push({code:'invalid_combination',pointer:own});
    if (complex ? !parameter.shape || parameter.shape.kind !== (parameter.type === 'record' ? 'object' : 'array') : Boolean(parameter.shape)) problems.push({code:'invalid_combination',pointer:own});
    for (const field of ['default','sample'] as const) if (parameter[field] !== undefined && !fitsParameter(parameter[field]!,parameter)) problems.push({code:'invalid_value',pointer:`${own}/${field}`});
  }
  return problems;
}
