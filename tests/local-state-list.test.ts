import { expect, it } from 'vitest';
import { checkOperand } from '../src/shared/composition/expression';
import { acceptsLocalValue, initialLocalValue } from '../src/shared/composition/shell';
import { createEnvironment, emptyOverlay } from '../src/preview2/projections';
import type { LocalField } from '../src/shared/composition/shell';
import { ActionEngine } from '../src/shared/composition/action-engine';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { runtimeLocalValue } from '../src/shared/composition/shell';
const field: LocalField = { id: 'zones', type: 'list', item: { kind: 'string' }, maxItems: 2, initial: [] };
it('seeds, reads and strictly matches list local state', () => {
  expect(initialLocalValue(field)).toEqual({ type: 'list', value: [] });
  expect(acceptsLocalValue(field, { type: 'list', value: ['a'] })).toBe(true);
  expect(acceptsLocalValue(field, { type: 'list', value: [1] })).toBe(false);
  expect(acceptsLocalValue(field, { type: 'list', value: ['a', 'b', 'c'] })).toBe(false);
  const facts = checkOperand({ type: 'read', from: { type: 'local-state', stateId: 'zones' }, as: 'list', missing: 'unavailable' }, '/value');
  expect([...facts.needs]).toEqual(['local-state-list', 'local-state-read']);
  expect(createEnvironment({ dataSources: [], localState: [field] }, {}, emptyOverlay).localState).toEqual({ zones: [] });
});

it('rolls list state back and commits/rolls back gesture-scoped entity toggles', async () => {
  const state = new Map<string, import('../src/shared/types').Json>([['zones', ['old']], ['selected', []]]);
  const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, local: id => runtimeLocalValue(state.get(id)), setLocal: (id, value) => state.set(id, value.value) });
  let fail = false;
  const engine = new ActionEngine({ call: async () => { if (fail) throw new Error('failed'); return null; }, target: () => 'sensor.demo', local: id => state.get(id), setLocal: (id, value) => state.set(id, value), field: () => field, environment: () => ({ read: () => ({ status: 'unavailable' }), item: { id: 'room' } }) }, store);
  const result = await engine.sequence({ type: 'sequence', steps: [{ type: 'set-local', stateId: 'zones', value: { type: 'list', items: [{ type: 'literal', value: 'new' }] } }], undo: { rollback: true, message: { type: 'literal', value: 'Undo' } } }, { toast: offer => { void offer.run(); } });
  expect(result.state).toBe('succeeded'); expect(state.get('zones')).toEqual(['old']);
  const optimistic = [{ target: { type: 'ha-entity' as const, sourceId: 'source', path: ['attributes', 'selected'] }, value: { type: 'collection' as const, op: 'toggle-member' as const, of: { type: 'literal' as const, value: [] }, value: { type: 'item' as const, path: ['id'] } }, revertMs: 5000 }];
  await engine.call({ id: 'toggle', domain: 'script', service: 'toggle', data: {}, response: false, optimistic });
  expect(store.entity('sensor.demo', ['attributes', 'selected'])).toEqual(['room']);
  fail = true; await engine.call({ id: 'toggle2', domain: 'script', service: 'toggle', data: {}, response: false, optimistic });
  expect(store.entity('sensor.demo', ['attributes', 'selected'])).toEqual(['room']);
});
