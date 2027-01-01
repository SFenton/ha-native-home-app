import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';

const item = (name: string) => ({ type: 'item' as const, path: [name] });
const literal = (value: string) => ({ type: 'literal' as const, value });
const props = { providerId: 'records', axis: 'vertical', spacing: { type: 'token', name: 's' }, layout: 'list', key: ['id'], limit: 500, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale', where: { type: 'exists', value: item('title') }, order: [{ value: item('rank'), kind: 'number', direction: 'ascending' }, { value: item('title'), kind: 'text', direction: 'ascending' }], sections: { by: item('group'), order: { type: 'first-seen' } } } as RepeatProps;
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `r${index}`, title: `Item ${index}`, rank: index % 7, group: `Group ${index % 20}` }));
const run = (count: number) => { const data = rows(count); const times: number[] = []; for (let index = 0; index < 11; index++) { const start = performance.now(); const result = evaluateRepeatCollection(props, data, { read: () => ({ status: 'unavailable' }) }); times.push(performance.now() - start); expect(result.rows).toHaveLength(count); expect(result.sections).toHaveLength(20); } times.sort((a, b) => a - b); return times[5]; };
it('G12: deterministic 250/500 counts and sub-3 scaling', () => { const small = run(250), large = run(500); console.log(`G12 250=${small.toFixed(3)}ms 500=${large.toFixed(3)}ms ratio=${(large / small).toFixed(3)}`); expect(large / small).toBeLessThan(3); });
