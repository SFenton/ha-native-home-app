// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createEnvironment } from '../src/preview2/projections';
import { LiveHouse, flowKey } from '../src/preview2/live-house';
import type { CompositionDocument } from '../src/shared/composition/schema';

const source = { id: 'answer', kind: 'model', model: 'pipeline@1', inputs: { title: 'Answer', parameters: [], request: { type: 'none', value: { type: 'literal', value: null } }, steps: [], output: { kind: 'record' }, schema: { kind: 'object', fields: { value: { shape: { kind: 'string' } } } } } } as CompositionDocument['dataSources'][number];
it('reads live flow answers and notifies only changed flow keys', () => {
  const store = new LiveHouse(), keys: string[] = []; store.subscribe(next => keys.push(...next));
  store.setFlowAnswer('answer', { status: 'value', output: { value: 'ready' } });
  store.setFlowAnswer('answer', { status: 'value', output: { value: 'ready' } });
  expect(keys).toEqual([flowKey('answer')]);
  expect(createEnvironment({ dataSources: [source] }, store.house).read('answer', ['value'])).toEqual({ status: 'value', value: 'ready' });
  store.setFlowAnswer('answer', { status: 'unavailable' });
  expect(createEnvironment({ dataSources: [source] }, store.house).read('answer', ['value'])).toEqual({ status: 'unavailable' });
});
