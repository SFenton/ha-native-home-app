import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyPage, mergePage } from '../src/shared/composition/pipeline/paging';
import { selectRegistry, type RegistrySnapshot } from '../src/shared/composition/pipeline';
import { foregroundInterval } from '../src/workspace2/data/liveRun';
import type { PipelineInputs } from '../src/shared/composition/pipeline';

const inputs: PipelineInputs = { title: 'Records', parameters: [], request: { type: 'service-response', domain: 'demo', service: 'search', timeoutSeconds: 10, responseShape: { kind: 'any' }, paging: { cursorField: 'cursor', nextCursor: ['next'], hasMore: ['more'], identity: ['id'], maximumItems: 4, maxPages: 3 } }, steps: [], output: { kind: 'records', max: 200 }, schema: { kind: 'any' } };
const registry: RegistrySnapshot = { revision: 1, areas: [], labels: [], entities: [{ entityId: 'light.demo_a', areaId: 'room', labels: ['device'] }, { entityId: 'light.demo_b', hidden: true }, { entityId: 'light.demo_c', disabled: true }] };
afterEach(() => vi.useRealTimers());

describe('W04 runtime', () => {
  it('ANDs facets, unions labels, excludes hidden/disabled, and caps in scalar order', () => {
    expect(selectRegistry({ domain: ['light'], areaId: ['room'], labelId: ['device'] }, registry, ['light.demo_b', 'light.demo_a', 'light.demo_c', 'light.demo_z'])).toEqual({ ids: ['light.demo_a'], truncated: false });
    expect(selectRegistry({ domain: ['light'], limit: 1 }, registry, ['light.demo_z', 'light.demo_a'])).toEqual({ ids: ['light.demo_a'], truncated: true });
    expect(selectRegistry({ domain: [] }, registry, ['light.demo_a'])).toEqual({ ids: [], truncated: false });
    expect(selectRegistry({ domain: ['light'], includeHidden: true, includeDisabled: true }, registry, ['light.demo_b', 'light.demo_c'])).toEqual({ ids: ['light.demo_b', 'light.demo_c'], truncated: false });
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
  it('sleeps only after the current interval settles and skips ticks with multiple loaded pages', async () => {
    vi.useFakeTimers();
    let finish: () => void = () => {}, allowed = true;
    const run = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const stop = foregroundInterval(run, 15, { now: () => Date.now(), visible: () => true, listen: () => () => {}, schedule: (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); } }, () => allowed);
    vi.advanceTimersByTime(15_000); expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000); expect(run).toHaveBeenCalledTimes(1);
    finish(); await Promise.resolve();
    vi.advanceTimersByTime(14_999); expect(run).toHaveBeenCalledTimes(1);
    allowed = false; vi.advanceTimersByTime(1); expect(run).toHaveBeenCalledTimes(1);
    allowed = true; vi.advanceTimersByTime(15_000); expect(run).toHaveBeenCalledTimes(2);
    finish(); await Promise.resolve(); stop();
  });
});
