// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { PipelineInputs } from '../src/shared/composition/pipeline';
import { foregroundInterval, resetLiveRuns, useLiveRun, usePagedRecords } from '../src/workspace2/data/liveRun';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import { createEnvironment, emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { Screen } from '../src/preview2/Screen';
import home from '../src/preview2/fixtures/home-domains.json';
import { resetServices } from '../src/workspace2/pickers/services';
import { recordsSessionKey, useRecords } from '../src/workspace2/data/useRecords';
import { useFlowData } from '../src/workspace2/data/useFlowData';

const document = home.document as unknown as CompositionDocument;
const house = houseFrom({ states: [{ entityId: 'sensor.demo_one', state: 'ready', name: 'Demo' }] });
const context: RenderContext = { mode: 'use', house, overlay: emptyOverlay, env: createEnvironment(document, house), field: () => undefined, local: () => undefined, run: () => {}, store: createSelectionStore(), previous: new Map() };
const wrapper = ({ children }: PropsWithChildren) => <WorkspaceDataProvider document={document} house={house}><RenderCtx.Provider value={context}>{children}</RenderCtx.Provider></WorkspaceDataProvider>;
const inputs: PipelineInputs = { title: 'Records', parameters: [{ name: 'search', type: 'string', value: { type: 'read', from: { type: 'local-state', stateId: 'query' }, as: 'string', missing: 'unavailable' }, debounceMs: 250 }], request: { type: 'service-response', domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'any' }, paging: { cursorField: 'cursor', nextCursor: ['next'], identity: ['id'] } }, steps: [{ id: 'records', op: 'get', path: ['records'] }], output: { kind: 'records', max: 200 }, schema: { kind: 'any' }, refresh: { on: ['open'], staleAfterSeconds: 300 } };
const response = (records: { id: string }[], next: string | null = null) => new Response(JSON.stringify({ source: 'live', at: 'now', response: { records, next }, output: records }), { headers: { 'Content-Type': 'application/json' } });
const settled = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { resetLiveRuns(); resetServices(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); resetLiveRuns(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('W04 session runtime', () => {
  it('keys paged requests by the active frame and local state and resets all pages on context changes', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: 'A' }], 'second')).mockResolvedValueOnce(response([{ id: 'B' }], 'third')).mockResolvedValueOnce(response([{ id: 'C' }]));
    vi.stubGlobal('fetch', fetch);
    const hook = renderHook(({ frame, local }) => usePagedRecords('scope:1:0:flow', inputs, 'use', { presentArgs: { recordId: frame }, localState: { query: local } }), { wrapper, initialProps: { frame: 'A', local: 'one' } });
    await settled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ presentArgs: { recordId: 'A' }, localState: { query: 'one' } });
    expect(hook.result.current.records).toEqual([{ id: 'A' }]);
    act(() => hook.result.current.loadMore());
    await settled();
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ cursor: 'second', presentArgs: { recordId: 'A' } });
    hook.rerender({ frame: 'B', local: 'two' });
    expect(hook.result.current).toMatchObject({ records: [], seen: [], pages: 0 });
    await settled();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toMatchObject({ presentArgs: { recordId: 'B' }, localState: { query: 'two' } });
    expect(JSON.parse(fetch.mock.calls[2][1].body)).not.toHaveProperty('cursor');
  });

  it('clears a pending local debounce and aborts an in-flight scoped request on dismiss', async () => {
    const fetch = vi.fn().mockImplementation(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetch);
    const hook = renderHook(({ local }) => useLiveRun('scope:1:0:flow', inputs, { presentArgs: { recordId: 'A' }, localState: { query: local } }), { wrapper, initialProps: { local: '' } });
    await tick(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    const signal = fetch.mock.calls[0][1].signal as AbortSignal;
    hook.rerender({ local: 'a' });
    await tick(100);
    hook.unmount();
    expect(signal.aborted).toBe(true);
    await tick(1000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('coalesces rapid paged local changes and retains rows, then resets when the presentation changes', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: 'A' }], 'second')).mockResolvedValueOnce(response([{ id: 'B' }], 'third'));
    vi.stubGlobal('fetch', fetch);
    const hook = renderHook(({ frame, local }) => usePagedRecords('scope:1:0:flow', inputs, 'use', { presentArgs: { recordId: frame }, localState: { query: local } }), { wrapper, initialProps: { frame: 'A', local: '' } });
    await settled();
    hook.rerender({ frame: 'A', local: 'd' });
    await tick(100);
    hook.rerender({ frame: 'A', local: 'de' });
    await tick(100);
    hook.rerender({ frame: 'A', local: 'demo' });
    expect(hook.result.current.records).toEqual([{ id: 'A' }]);
    await tick(249);
    expect(fetch).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[1][1].body).localState).toEqual({ query: 'demo' });
    expect(hook.result.current.records).toEqual([{ id: 'B' }]);
    hook.rerender({ frame: 'B', local: 'demo' });
    expect(hook.result.current.records).toEqual([]);
  });

  it('refreshes page one at the read-only interval, waits for settlement, and skips page two and hidden state', async () => {
    let release: (response: Response) => void = () => {};
    const fetch = vi.fn().mockImplementation((_url, init) => {
      if (String(_url).includes('services')) return Promise.resolve(new Response(JSON.stringify([{ domain: 'demo', services: [{ service: 'records', fields: {}, target: false, readOnly: true }] }])));
      if (fetch.mock.calls.filter(call => String(call[0]).includes('flow-run')).length === 1) return Promise.resolve(response([{ id: 'A' }], 'second'));
      if (JSON.parse(init.body).cursor) return Promise.resolve(response([{ id: 'B' }], 'third'));
      return new Promise<Response>(resolve => { release = resolve; });
    });
    vi.stubGlobal('fetch', fetch);
    const refresh = { ...inputs, refresh: { on: ['interval' as const], intervalSeconds: 15, staleAfterSeconds: 300 } };
    const hook = renderHook(() => usePagedRecords('interval', refresh, 'use'), { wrapper });
    await settled();
    await tick(15_000);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(2);
    await tick(30_000);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(2);
    await act(async () => { release(response([{ id: 'A' }], 'second')); });
    act(() => hook.result.current.loadMore());
    await settled();
    expect(hook.result.current.pages).toBe(2);
    await tick(60_000);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(3);
    hook.unmount();
    await tick(60_000);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(3);
  });

  it('finds scoped dynamic entities through computed and transitive source operands, never literal lookalikes', () => {
    const entity = { id: 'entity', kind: 'ha-entity', entityId: { type: 'present-arg', name: 'record', path: [] } } as CompositionDocument['dataSources'][number];
    const pipeline = (id: string, operand: unknown) => ({ id, kind: 'model', model: 'pipeline@1', inputs: { ...inputs, parameters: [{ name: 'value', type: 'string', value: operand }] } }) as CompositionDocument['dataSources'][number];
    const read = { type: 'read', from: { type: 'source', sourceId: 'entity', path: ['state'] }, as: 'string', missing: 'unavailable' };
    const middle = pipeline('middle', { type: 'text', op: 'upper', of: read });
    const top = pipeline('top', { type: 'choose', cases: [], otherwise: { type: 'read', from: { type: 'source', sourceId: 'middle', path: ['value'] }, as: 'string', missing: 'unavailable' } });
    expect(recordsSessionKey('top', inputs, [entity, middle, top], 3, 2)).toBe('top:3:2');
    expect(recordsSessionKey('top', inputs, [entity, middle, top])).toBe('top');
    expect(recordsSessionKey('plain', { ...inputs, parameters: [{ name: 'plain', type: 'string', value: { type: 'literal', value: 'present-arg' } }] }, [entity], 3)).toBe('plain');
  });

  it('debounces computed local-state operands and retains rows when only the search changes', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: 'A' }])).mockResolvedValueOnce(response([{ id: 'B' }]));
    vi.stubGlobal('fetch', fetch);
    const computed = { ...inputs, parameters: [{ name: 'search', type: 'string' as const, value: { type: 'text' as const, op: 'trim' as const, of: { type: 'read' as const, from: { type: 'local-state' as const, stateId: 'query' }, as: 'string' as const, missing: 'unavailable' as const } } }] };
    const hook = renderHook(({ local }) => usePagedRecords('computed', computed, 'use', { localState: { query: local } }), { wrapper, initialProps: { local: '' } });
    await settled();
    hook.rerender({ local: ' a' }); await tick(50);
    hook.rerender({ local: ' ab' }); await tick(249);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(hook.result.current.records).toEqual([{ id: 'A' }]);
    await tick(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(hook.result.current.records).toEqual([{ id: 'B' }]);
  });

  it('clears rows immediately when a computed local parameter changes the evaluated target entity', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response([{ id: 'A' }])).mockResolvedValueOnce(response([{ id: 'B' }]));
    vi.stubGlobal('fetch', fetch);
    const target = { ...inputs, parameters: [{ name: 'entity', type: 'entity-id' as const, value: { type: 'text' as const, op: 'trim' as const, of: { type: 'read' as const, from: { type: 'local-state' as const, stateId: 'entity' }, as: 'string' as const, missing: 'unavailable' as const } } }], request: { type: 'service-response' as const, domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'any' as const }, paging: { cursorField: 'cursor', nextCursor: ['next'], identity: ['id'] }, target: { entity_id: { type: 'param' as const, name: 'entity' } } } } satisfies PipelineInputs;
    const hook = renderHook(({ entity }) => usePagedRecords('target', target, 'use', { localState: { entity } }), { wrapper, initialProps: { entity: 'sensor.demo_one' } });
    await settled();
    hook.rerender({ entity: 'sensor.demo_two' });
    expect(hook.result.current.records).toEqual([]);
    await tick(249);
    expect(fetch).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(hook.result.current.records).toEqual([{ id: 'B' }]);
  });

  it('fetches once when Edit records the same request key before Use', async () => {
    const fetch = vi.fn().mockResolvedValue(response([{ id: 'A' }]));
    vi.stubGlobal('fetch', fetch);
    const hook = renderHook(({ mode }) => usePagedRecords('transition', inputs, mode), { wrapper, initialProps: { mode: 'edit' as 'edit' | 'use' } });
    await settled();
    expect(fetch).not.toHaveBeenCalled();
    hook.rerender({ mode: 'use' });
    await settled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(hook.result.current.records).toEqual([{ id: 'A' }]);
  });

  it('runs a non-paged Use flow once and never schedules a second interval', async () => {
    const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(String(url).includes('services') ? new Response(JSON.stringify([{ domain: 'demo', services: [{ service: 'records', fields: {}, target: false, readOnly: true }] }])) : response([{ id: 'A' }])));
    vi.stubGlobal('fetch', fetch);
    const unpaged = { ...inputs, request: { type: 'service-response' as const, domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'any' as const } }, refresh: { on: ['interval' as const], intervalSeconds: 15, staleAfterSeconds: 300 } };
    const hook = renderHook(() => useRecords('unpaged', unpaged), { wrapper });
    await settled();
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(1);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('services'))).toHaveLength(1);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(hook.result.current.state).toBe('ready');
    await tick(15_000);
    await tick(1);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(2);
  });

  it('starts the interval after initial settlement and does not advance last after a failure', async () => {
    let release: () => void = () => {};
    const fetch = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes('services')) return Promise.resolve(new Response(JSON.stringify([{ domain: 'demo', services: [{ service: 'records', readOnly: true }] }])));
      if (fetch.mock.calls.filter(call => String(call[0]).includes('flow-run')).length === 1) return new Promise<Response>(resolve => { release = () => resolve(response([{ id: 'A' }])); });
      return Promise.resolve(response([{ id: 'B' }]));
    });
    vi.stubGlobal('fetch', fetch);
    const refresh = { ...inputs, refresh: { on: ['interval' as const], intervalSeconds: 15, staleAfterSeconds: 300 } };
    renderHook(() => usePagedRecords('settlement', refresh, 'use'), { wrapper });
    await tick(10_000);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(1);
    await act(async () => { release(); });
    await tick(14_999);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(1);
    await tick(1);
    expect(fetch.mock.calls.filter(call => String(call[0]).includes('flow-run'))).toHaveLength(2);
    let now = 0, visible = true;
    const notify = new Set<() => void>(), timers = new Map<() => void, number>();
    const host = { now: () => now, visible: () => visible, listen: (callback: () => void) => { notify.add(callback); return () => notify.delete(callback); }, schedule: (callback: () => void, ms: number) => { timers.set(callback, now + ms); return () => timers.delete(callback); } };
    let fail = true;
    const run = vi.fn(() => fail ? Promise.reject(new Error('failed')) : Promise.resolve());
    foregroundInterval(run, 15, host);
    now = 15_000; for (const [callback, at] of [...timers]) if (at <= now) { timers.delete(callback); callback(); }
    await settled();
    visible = false; notify.forEach(callback => callback()); now = 29_000; visible = true; notify.forEach(callback => callback());
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keys transitive dynamic HA entity IDs to the presentation frame', () => {
    const entity = (id: string, entityId: unknown) => ({ id, kind: 'ha-entity', entityId }) as CompositionDocument['dataSources'][number];
    const a = entity('a', { type: 'present-arg', name: 'record', path: [] });
    const b = entity('b', { type: 'read', from: { type: 'source', sourceId: 'a', path: ['entityId'] }, as: 'entity-id', missing: 'unavailable' });
    const c = entity('c', { type: 'read', from: { type: 'source', sourceId: 'b', path: ['entityId'] }, as: 'entity-id', missing: 'unavailable' });
    const flow = { ...inputs, parameters: [{ name: 'entity', type: 'entity-id' as const, value: { type: 'read' as const, from: { type: 'source' as const, sourceId: 'c', path: ['entityId'] }, as: 'entity-id' as const, missing: 'unavailable' as const } }] };
    expect(recordsSessionKey('flow', flow, [a, b, c], 5, 2)).toBe('flow:5:2');
  });

  it('resolves chained scoped HA parameters through browser FlowContext.read for paged requests and live flow evaluation', async () => {
    const sources = [
      { id: 'a', kind: 'ha-entity', entityId: { type: 'present-arg', name: 'entity', path: [] } },
      { id: 'b', kind: 'ha-entity', entityId: { type: 'read', from: { type: 'source', sourceId: 'a', path: ['entityId'] }, as: 'entity-id', missing: 'unavailable' } },
    ] as CompositionDocument['dataSources'];
    const parameter = { name: 'entity', type: 'entity-id' as const, value: { type: 'read' as const, from: { type: 'source' as const, sourceId: 'b', path: ['entityId'] }, as: 'entity-id' as const, missing: 'unavailable' as const } };
    const page: PipelineInputs = { ...inputs, parameters: [parameter], request: { type: 'service-response', domain: 'demo', service: 'records', target: { entity_id: { type: 'param', name: 'entity' } }, timeoutSeconds: 10, responseShape: { kind: 'any' }, paging: { cursorField: 'cursor', nextCursor: ['next'], identity: ['id'] } } };
    const reader: PipelineInputs = { ...inputs, parameters: [parameter], request: { type: 'none', value: { type: 'param', name: 'entity' } }, steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' } };
    const presentArgs = { entity: 'sensor.demo_one' };
    const environment = createEnvironment({ dataSources: sources }, house, emptyOverlay, undefined, undefined, presentArgs);
    const fetch = vi.fn().mockResolvedValue(response([{ id: 'A' }]));
    vi.stubGlobal('fetch', fetch);
    const browser = ({ children }: PropsWithChildren) => <WorkspaceDataProvider document={{ ...document, dataSources: sources }} house={house}><RenderCtx.Provider value={{ ...context, env: environment, sources, presentationId: 5, frameIndex: 2 }}>{children}</RenderCtx.Provider></WorkspaceDataProvider>;
    const hook = renderHook(() => ({ page: useRecords('flow', page), reader: useFlowData('reader', reader, { key: 'reader', presentArgs }) }), { wrapper: browser });
    await settled();
    expect(hook.result.current.reader.result).toMatchObject({ status: 'ok', output: 'sensor.demo_one' });
    expect(hook.result.current.page.records).toEqual([{ id: 'A' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.inputs.request.target.entity_id).toEqual({ type: 'literal', value: 'sensor.demo_one' });
    expect(body.sources.map((source: { id: string }) => source.id)).toEqual(['a', 'b']);
  });

  it('replays the same frozen present from a confirmation after its row changes', () => {
    const modal = { ...document.modals[0], id: 'w04-detail', parameters: { recordId: { type: 'string' } }, components: [{ id: 'frozen', title: 'Frozen', type: 'text', layout: { span: 1 }, props: { value: { type: 'expr', value: { type: 'present-arg', name: 'recordId' } }, style: 'body', unavailableText: 'Unavailable' } }] } as CompositionDocument['modals'][number];
    const base = { ...document, navigation: { ...document.navigation, initialPageId: document.pages[0].id, initialTabId: null, tabs: [] }, pages: [{ ...document.pages[0], components: [] }], modals: [modal], levels: undefined, dataSources: [{ id: 'flow', kind: 'model', model: 'pipeline@1', inputs }] } as CompositionDocument;
    const action = (item: string) => ({ id: 'w04-open', title: 'Open', type: 'primary-button', layout: { span: 1 }, props: {}, action: { type: 'present', modalId: 'w04-detail', ifPresented: 'replace', arguments: { recordId: { type: 'item', path: ['id'] } }, confirmation: { type: 'additional', title: 'Open?', confirmLabel: 'Open', cancelLabel: 'Cancel' } }, item } as never);
    const node = (item: string) => {
      const next = action(item) as Record<string, unknown>; return { ...next, type: 'repeat', children: [{ ...next, id: 'w04-cell', type: 'primary-button' }], props: { providerId: 'flow', axis: 'vertical', spacing: { type: 'token', name: 's' }, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale' } } as never;
    };
    const mount = (item: string) => <Preview2 document={{ ...base, pages: [{ ...base.pages[0], components: [node(item)] }] }} mode="use" surface={{ kind: 'page', id: base.pages[0].id }} onSurfaceChange={() => {}} onSelect={() => {}} window={previewWindows[0]} bezel={false} house={house} overlay={emptyOverlay} onOverlayChange={() => {}} records={() => ({ state: 'ready', records: [{ id: item }] })}/>;
    const view = render(mount('A'));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    view.rerender(mount('B'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('A', { exact: true })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('draws the top pushed modal and its nearest frame in the adaptive column', () => {
    const root = { ...document.modals[0], id: 'w04-adaptive', title: 'Adaptive', presentation: { ...document.modals[0].presentation, adaptive: true }, parameters: { record: { type: 'string' as const } }, components: [] };
    const pushed = { ...root, id: 'w04-pushed', title: 'Pushed', parameters: { record: { type: 'string' as const, default: 'default' } }, components: [{ id: 'w04-frame', title: 'Frame', type: 'text', layout: { span: 1 }, props: { value: { type: 'expr', value: { type: 'present-arg', name: 'record' } }, style: 'body', unavailableText: 'Unavailable' } }] } as CompositionDocument['modals'][number];
    const base = { ...document, navigation: { ...document.navigation, initialPageId: document.pages[0].id, initialTabId: null, tabs: [] }, modals: [root, pushed] } as CompositionDocument;
    const nav = { tabId: undefined, stacks: { '': [base.pages[0].id] }, sheets: [{ id: 1, modalId: root.id, arguments: { record: 'root' }, pages: [pushed.id], frameArguments: [{ record: 'pushed' }] }], motion: 'none' as const, scrollTop: 0 };
    render(<RenderCtx.Provider value={context}><Screen document={base} nav={nav} window={previewWindows.find(item => item.name === 'iPad sideways')!}/></RenderCtx.Provider>);
    const column = screen.getByTestId('adaptive-column');
    expect(within(column).getByRole('heading', { name: 'Pushed' })).toBeTruthy();
    expect(within(column).getByText('pushed')).toBeTruthy();
    expect(within(column).queryByText('root')).toBeNull();
  });
});
