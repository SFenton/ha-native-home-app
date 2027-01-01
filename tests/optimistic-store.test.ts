import { describe, expect, it } from 'vitest';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';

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
});
