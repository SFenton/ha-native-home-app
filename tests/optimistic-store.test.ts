import { describe, expect, it } from 'vitest';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import type { RuntimeLocalValue } from '../src/shared/composition/shell';

describe('generic optimistic store', () => {
  it('only clears liveChange when the live value changes and a confirmation only on equality', () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const target = { type: 'entity' as const, id: 'light.demo', path: ['state'] };
    const owner = { visualSite: 'tile', controlKey: 'open', generation: 1 };
    store.commit({ target, owner, value: 'on', clearOn: 'liveChange' }, 'off');
    store.live(target, 'off');
    expect(store.read(target)).toBe('on');
    store.live(target, 'unknown');
    expect(store.read(target)).toBeUndefined();
    store.commit({ target, owner, value: 'on', clearOn: 'confirmation' }, 'off');
    store.live(target, 'unknown');
    expect(store.read(target)).toBe('on');
    store.live(target, 'on');
    expect(store.read(target)).toBeUndefined();
  });
  it('projects pipeline items without changing the base and keeps state-only pending separate', () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const base = [{ id: 'one', title: 'Old' }];
    const owner = { visualSite: 'tile', controlKey: 'open', generation: 1 };
    store.commit({ target: { type: 'pipeline', sourceId: 'rows', field: 'id', key: 'one' }, owner, op: 'patch', value: { title: 'New' } }, undefined);
    expect(store.project('rows', base)).toEqual([{ id: 'one', title: 'New' }]);
    expect(base).toEqual([{ id: 'one', title: 'Old' }]);
    expect(store.isPending('tile', true)).toBe(false);
    expect(store.isPending('tile')).toBe(true);
  });
  it('retains entity and pipeline overlays across acceptance until live confirmation', () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const owner = { visualSite: 'tile', controlKey: 'open', generation: 1 };
    const entity = { type: 'entity' as const, id: 'light.demo', path: ['attributes', 'brightness'] };
    store.commit({ target: entity, owner, value: 100, clearOn: 'confirmation' }, 10);
    store.commit({ target: { type: 'pipeline', sourceId: 'rows', field: 'id', key: 'one' }, owner, op: 'patch', value: { title: 'New' }, clearOn: 'confirmation' }, undefined);
    store.accepted(owner);
    expect(store.read(entity)).toBe(100);
    expect(store.project('rows', [{ id: 'one', title: 'Old' }])).toEqual([{ id: 'one', title: 'New' }]);
    store.live(entity, 50);
    store.sourcePublished('rows', [{ id: 'one', title: 'Old' }]);
    expect(store.read(entity)).toBe(100);
    expect(store.project('rows', [{ id: 'one', title: 'Old' }])).toEqual([{ id: 'one', title: 'New' }]);
    store.live(entity, 100);
    store.sourcePublished('rows', [{ id: 'one', title: 'New' }]);
    expect(store.read(entity)).toBeUndefined();
    expect(store.project('rows', [{ id: 'one', title: 'New' }])).toEqual([{ id: 'one', title: 'New' }]);
    expect(store.isPending('tile')).toBe(false);
  });
  it('retains a confirmation patch when a published row is absent or stale and requires all fields', () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const owner = { visualSite: 'tile', controlKey: 'open', generation: 1 };
    store.commit({ target: { type: 'pipeline', sourceId: 'rows', field: 'id', key: 'one' }, owner, op: 'patch', value: { title: 'New', count: 2 }, clearOn: 'confirmation' }, undefined);
    store.accepted(owner);
    store.sourcePublished('rows', []);
    store.sourcePublished('rows', [{ id: 'one', title: 'New', count: 1 }]);
    expect(store.isPending('tile')).toBe(true);
    store.sourcePublished('rows', [{ id: 'one', title: 'New', count: 2 }]);
    expect(store.isPending('tile')).toBe(false);
  });
  it('isolates snapshots, entity layers and pipeline layers for distinct controls on one site', () => {
    const values = new Map<string, RuntimeLocalValue>([['a', { type: 'boolean', value: false }], ['b', { type: 'boolean', value: false }]]);
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, local: id => values.get(id), setLocal: (id, value) => values.set(id, value) });
    const a = { visualSite: 'site', controlKey: 'a', generation: 1 }, b = { visualSite: 'site', controlKey: 'b', generation: 1 };
    const entity = { type: 'entity' as const, id: 'light.demo_lamp', path: ['state'] };
    const pipeline = { type: 'pipeline' as const, sourceId: 'rows', field: 'id', key: 'one' };
    const base = [{ id: 'one', title: 'Base' }];
    for (const [owner, stateId, value] of [[a, 'a', 'on'], [b, 'b', 'off']] as const) {
      store.snapshot(owner, stateId, { type: 'boolean', value: false }, { type: 'boolean', value: true });
      values.set(stateId, { type: 'boolean', value: true });
      store.commit({ target: entity, owner, value, clearOn: 'confirmation' }, 'unknown');
      store.commit({ target: pipeline, owner, op: 'patch', value: { title: stateId }, clearOn: 'confirmation' }, undefined);
    }
    expect(store.read(entity)).toBe('off');
    expect(store.project('rows', base)).toEqual([{ id: 'one', title: 'b' }]);
    store.rollback(b);
    expect(values.get('a')).toEqual({ type: 'boolean', value: true });
    expect(values.get('b')).toEqual({ type: 'boolean', value: false });
    expect(store.read(entity)).toBe('on');
    expect(store.project('rows', base)).toEqual([{ id: 'one', title: 'a' }]);
    expect(store.isPending('site')).toBe(true);
    store.rollback(a);
    expect(values.get('a')).toEqual({ type: 'boolean', value: false });
    expect(store.read(entity)).toBeUndefined();
    expect(store.project('rows', base)).toEqual(base);
    expect(store.isPending('site')).toBe(false);
  });
  it('accepts and rejects only the exact owner and keeps visual failures aggregated', () => {
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const a = { visualSite: 'site', controlKey: 'a', generation: 1 }, b = { visualSite: 'site', controlKey: 'b', generation: 1 };
    const target = { type: 'pipeline' as const, sourceId: 'rows', field: 'id', key: 'one' };
    store.commit({ target, owner: a, op: 'patch', value: { title: 'a' }, clearOn: 'confirmation' }, undefined);
    store.commit({ target, owner: b, op: 'patch', value: { title: 'b' }, clearOn: 'confirmation' }, undefined);
    store.accepted(a);
    store.sourcePublished('rows', [{ id: 'one', title: 'a' }]);
    expect(store.project('rows', [{ id: 'one', title: 'base' }])).toEqual([{ id: 'one', title: 'b' }]);
    store.reject(b);
    expect(store.project('rows', [{ id: 'one', title: 'base' }])).toEqual([{ id: 'one', title: 'base' }]);
    expect(store.isFailed('site')).toBe(true);
  });
  it('rolls repeated snapshots back in reverse order without crossing an intervening change', () => {
    let value: RuntimeLocalValue = { type: 'boolean', value: true };
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, local: () => value, setLocal: (_id, next) => { value = next; } });
    const owner = { visualSite: 'site', controlKey: 'a', generation: 1 };
    store.snapshot(owner, 'a', { type: 'boolean', value: true }, { type: 'boolean', value: false });
    store.snapshot(owner, 'a', { type: 'boolean', value: false }, { type: 'boolean', value: true });
    store.rollback(owner);
    expect(value).toEqual({ type: 'boolean', value: true });
  });
});
