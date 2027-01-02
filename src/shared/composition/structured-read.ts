import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import type { Environment, ReadResult } from './evaluator';
import { expressionPathIssues } from './expression';
import type { CompositionIssue } from './json';

export const structuredReadSchema = z.strictObject({
  type: z.literal('source'), sourceId: identifierSchema, path: z.array(z.string().max(160)).min(1).max(8),
});
export type StructuredRead = z.infer<typeof structuredReadSchema>;
export const readStructured = (read: StructuredRead, env: Environment): ReadResult => env.read(read.sourceId, read.path);
export function checkStructuredRead(read: StructuredRead, path: string, sources: ReadonlyMap<string, unknown>, issues: CompositionIssue[], reference?: (id: string, path: string) => void) {
  const source = sources.get(read.sourceId) as { kind: string; model?: string; inputs?: { output?: { kind: string } } } | undefined;
  if (!source) issues.push({ code: 'invalid_reference', pointer: `${path}/sourceId` });
  else {
    reference?.(read.sourceId, `${path}/sourceId`);
    const legal = source.kind === 'ha-entity' ? read.path.length === 1 && read.path[0] === 'state' || read.path[0] === 'attributes'
      : source.kind === 'model' && source.model === 'pipeline@1' && source.inputs?.output?.kind === 'record';
    if (!legal) issues.push({ code: 'invalid_reference', pointer: `${path}/path` });
  }
  issues.push(...expressionPathIssues(read.path, `${path}/path`, 'invalid_value'));
}
