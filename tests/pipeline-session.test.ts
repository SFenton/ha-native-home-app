import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyPage, mergePage } from '../src/shared/composition/pipeline/paging';
import { selectRegistry, type RegistrySnapshot } from '../src/shared/composition/pipeline';
import { foregroundInterval } from '../src/workspace2/data/liveRun';
import type { PipelineInputs } from '../src/shared/composition/pipeline';

const inputs: PipelineInputs = { title: 'Records', parameters: [], request: { type: 'service-response', domain: 'demo', service: 'search', timeoutSeconds: 10, responseShape: { kind: 'any' }, paging: { cursorField: 'cursor', nextCursor: ['next'], hasMore: ['more'], identity: ['id'], maximumItems: 4, maxPages: 3 } }, steps: [], output: { kind: 'records', max: 200 }, schema: { kind: 'any' } };
const registry: RegistrySnapshot = { revision: 1, areas: [], labels: [], entities: [{ entityId: 'light.a', areaId: 'room', labels: ['device'] }, { entityId: 'light.b', hidden: true }, { entityId: 'light.c', disabled: true }] };
afterEach(() => vi.useRealTimers());

describe('W04 runtime', () => {
  it('ANDs facets, unions labels, excludes hidden/disabled, and caps in scalar order', () => {
    expect(selectRegistry({ domain: ['light'], areaId: ['room'], labelId: ['device'] }, registry, ['light.b', 'light.a', 'light.c', 'light.z'])).toEqual({ ids: ['light.a'], truncated: false });
    expect(selectRegistry({ domain: ['light'], limit: 1 }, registry, ['light.z', 'light.a'])).toEqual({ ids: ['light.a'], truncated: true });
    expect(selectRegistry({ domain: [] }, registry, ['light.a'])).toEqual({ ids: [], truncated: false });
    expect(selectRegistry({ domain: ['light'], includeHidden: true, includeDisabled: true }, registry, ['light.b', 'light.c'])).toEqual({ ids: ['light.b', 'light.c'], truncated: false });
  });
  it('appends, updates identities in place, resets, and refuses repeated cursors', () => {
    const first = mergePage(emptyPage(), inputs, { next: 'a', more: true }, [{ id: '1', title: 'one' }]);
    const second = mergePage(first, inputs, { next: 'b', more: true }, [{ id: '1', title: 'new' }, { id: '2' }]);
    expect(second.records).toEqual([{ id: '1', title: 'new' }, { id: '2' }]);
    expect(() => mergePage(second, inputs, { next: 'a', more: true }, [])).toThrow('already used');
    expect(() => mergePage(second, inputs, { next: null, more: true }, [])).toThrow('no next cursor');
    expect(() => mergePage(second, inputs, { next: 'c', more: true }, [{ title: 'missing' }])).toThrow('no identity');
    expect(mergePage(emptyPage(), inputs, { next: 'a', more: true }, [{ id: '3' }]).records).toEqual([{ id: '3' }]);
    expect(mergePage({ ...second, emptyPages: 2 }, inputs, { next: 'c', more: true }, []).auto).toBe(false);
  });
  it('pauses foreground intervals and runs once when stale on return', () => {
    vi.useFakeTimers();
    let visible = true;
    const run = vi.fn(), listeners = new Set<() => void>();
    const stop = foregroundInterval(run, 15, { now: () => Date.now(), visible: () => visible, listen: fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, schedule: (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); } });
    vi.advanceTimersByTime(15_000); expect(run).toHaveBeenCalledTimes(1);
    visible = false; listeners.forEach(fn => fn());
    vi.advanceTimersByTime(60_000); expect(run).toHaveBeenCalledTimes(1);
    visible = true; listeners.forEach(fn => fn()); expect(run).toHaveBeenCalledTimes(2);
    stop(); vi.advanceTimersByTime(60_000); expect(run).toHaveBeenCalledTimes(2);
  });
});
