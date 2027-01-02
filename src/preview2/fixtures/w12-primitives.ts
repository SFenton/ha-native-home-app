import type { CompositionDocument } from '../../shared/composition/schema';
import type { Operand } from '../../shared/composition/expression';
import type { PipelineStep } from '../../shared/composition/pipeline/schema';

const literal = (value: string | number | boolean): Operand => ({ type: 'literal', value });
const field = (path: string[]): Operand => ({ type: 'item', path });
const count = (states: string[]): Operand => ({ type: 'choose', cases: [{ when: { type: 'in', value: field(['state']), in: states.map(literal) }, then: literal(1) }], otherwise: literal(0) });
const steps = (total: number): PipelineStep[] => [
  { id: 'lit', op: 'running-sum', value: count(['on']), into: 'lit', nullPropagates: false },
  { id: 'dead', op: 'running-sum', value: count(['unavailable', 'unknown']), into: 'dead', nullPropagates: false },
  { id: 'max', op: 'annotate', fields: { lit: { aggregate: 'max', value: field(['lit']) }, dead: { aggregate: 'max', value: field(['dead']) } } },
  { id: 'first', op: 'first' },
  { id: 'text', op: 'map', fields: { lit: field(['lit']), dead: field(['dead']), state: { type: 'choose', cases: [{ when: { type: 'compare', op: 'above', left: field(['lit']), right: literal(0) }, then: literal('active') }], otherwise: literal('idle') }, text: { type: 'choose', cases: [
    { when: { type: 'compare', op: 'above', left: field(['lit']), right: literal(0) }, then: { type: 'choose', cases: [{ when: { type: 'all', of: [{ type: 'compare', op: 'eq', left: field(['lit']), right: literal(1) }, { type: 'compare', op: 'eq', left: literal(total), right: literal(1) }] }, then: literal('On') }], otherwise: { type: 'format', pattern: '{lit} On', args: { lit: field(['lit']) } } } },
    { when: { type: 'compare', op: 'above', left: field(['dead']), right: literal(0) }, then: literal('Unavailable') },
  ], otherwise: literal('Off') } } },
];
export function lightSummary(id: string, entityIds: readonly string[]): CompositionDocument['dataSources'][number] {
  return { id, kind: 'model', model: 'pipeline@1', inputs: { title: 'Lights', parameters: [], request: { type: 'entities', entityIds: entityIds.map(entityId => ({ type: 'literal', value: entityId })), attributes: [] }, steps: steps(entityIds.length), output: { kind: 'record' }, schema: { kind: 'object', fields: { lit: { shape: { kind: 'number' } }, dead: { shape: { kind: 'number' } }, state: { shape: { kind: 'string' } }, text: { shape: { kind: 'string' } } } } } };
}
export const read = (sourceId: string, path = 'state', as: 'string' | 'number' = 'string') => ({ type: 'read' as const, from: { type: 'source' as const, sourceId, path: [path] }, as, missing: 'unavailable' as const });
