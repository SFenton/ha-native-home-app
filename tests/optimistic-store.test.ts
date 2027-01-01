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
});
