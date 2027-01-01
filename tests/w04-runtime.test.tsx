// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { PipelineInputs } from '../src/shared/composition/pipeline';
import { resetLiveRuns, useLiveRun, usePagedRecords } from '../src/workspace2/data/liveRun';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import { createEnvironment, emptyOverlay, houseFrom } from '../src/preview2/projections';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import home from '../src/preview2/fixtures/home-domains.json';
import { resetServices } from '../src/workspace2/pickers/services';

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
});
