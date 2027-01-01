// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConnectionsDialog from '../src/workspace2/connections/ConnectionsDialog';
import { SecretField } from '../src/workspace2/connections/SecretField';
import { RemoteImageNode } from '../src/preview2/nodes/remote-image';
import { RenderCtx } from '../src/preview2/render-context';
import type { RemoteImageNode as RemoteNode } from '../src/shared/composition/schema';
import { planAction } from '../src/preview2/actions';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';
import { readFileSync } from 'node:fs';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { RowsProvider } from '../src/workspace2/rows';
import RequestSection from '../src/workspace2/data/RequestSection';
import { flowById, newFlow } from '../src/workspace2/data/flow';
import { connectionDraft, localSample, localShape, requestDraft } from '../src/workspace2/connections/api';
import { flowData } from '../src/workspace2/data/samples';
import { createDraft } from '../src/workspace2/editors/draft';
import OperationPage from '../src/workspace2/flow-form/OperationPage';
import type { FormFlow } from '../src/shared/composition/form-flow';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const node: RemoteNode = { id: 'image', title: 'Image', type: 'remote-image', layout: {}, props: { image: { type: 'http-request', requestId: 'demo-items', params: {} }, aspect: 'card', fit: 'contain', corner: 'card', placeholderSymbol: 'photo' }, a11y: { element: 'image', label: { type: 'literal', value: 'Preview image' } } };
const document = () => JSON.parse(readFileSync('src/preview2/fixtures/home-domains.json', 'utf8')).document as CompositionDocument;
const fetchBroker = (body: unknown = {}, requestId = 'demo-items') => {
  const fetch = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/connections')) return { ok: true, json: async () => ({ revision: 1, connections: [connectionDraft()] }) };
    if (url.endsWith('/requests')) return { ok: true, json: async () => ({ revision: 1, requests: [{ ...requestDraft('demo-api'), id: requestId, name: 'Demo Items', published: true }] }) };
    if (url.endsWith('/test')) return { ok: true, json: async () => ({ ok: true, status: 200, durationMs: 1, contentType: 'application/json', bytes: 2, body }) };
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetch); return fetch;
};
const openRequest = async () => { render(<ConnectionsDialog/>); await waitFor(() => expect(screen.getByRole('button', { name: /Demo Items/ })).toBeTruthy()); fireEvent.click(screen.getByRole('button', { name: /Demo Items/ })); };
const runCalls = (fetch: ReturnType<typeof fetchBroker>) => fetch.mock.calls.filter(([url]) => url.endsWith('/test'));
describe('HTTP connector UI', () => {
  it('keeps secrets write-only and clears input on failure', async () => {
    const save = vi.fn().mockRejectedValue(new Error('Could not save'));
    render(<SecretField saved onSave={save}/>);
    const input = screen.getByLabelText('Secret') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'demo-secret' } }); fireEvent.click(screen.getByText('Save Secret'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Could not save'));
    expect(save).toHaveBeenCalledWith('demo-secret'); expect(input.value).toBe('');
  });
  it('shows broker errors accessibly and a non-GET default requires confirmation', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revision: 1, connections: [], requests: [] }) });
    vi.stubGlobal('fetch', fetch);
    render(<ConnectionsDialog/>);
    await waitFor(() => expect(screen.getByText('No requests yet.')).toBeTruthy());
    fireEvent.click(screen.getByText('New Request'));
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'POST' } });
    expect(screen.getByLabelText('Access').getAttribute('value')).toBe(null);
    expect((screen.getByLabelText('Allow writes') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByRole('checkbox', { name: /Confirm POST/ })).toBeNull();
    fireEvent.click(screen.getByText('Run Test'));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm POST' })).toBeTruthy();
  });
  it('keeps a sample for Preview2 and captures only the inferred shape for a flow', async () => {
    const id = 'capture-demo', value = { title: 'Local sample only', count: 3 };
    fetchBroker(value, id);
    await openRequest();
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep as sample' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Keep as sample' }));
    expect(localSample(id)).toEqual(value); expect(localShape(id)).toBeUndefined();
    const made = newFlow(document(), 'http'), source = flowById(made.document, made.id)!;
    const inputs = { ...source.inputs, request: { type: 'http-request' as const, requestId: id, params: {}, timeoutSeconds: 10, responseShape: { kind: 'any' as const } } };
    expect(flowData(inputs, { context: { clock: { now: '2026-11-12T09:41:00', utcOffsetMinutes: 0 } } })).toMatchObject({ source: 'sample', response: value });
    fireEvent.click(screen.getByRole('button', { name: 'Use as response shape' }));
    expect(localShape(id)).toMatchObject({ kind: 'object', fields: { title: { shape: { kind: 'string' } }, count: { shape: { kind: 'number' } } } });
    const edit = vi.fn();
    const rows = render(<RowsProvider value={{ document: made.document, onChange: vi.fn(), onError: vi.fn() }}><RequestSection inputs={inputs} edit={edit}/></RowsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Apply captured shape' }));
    expect(edit).toHaveBeenCalledOnce();
    const change = edit.mock.calls[0][0](inputs);
    expect(change.request.responseShape).toEqual(localShape(id));
    expect(JSON.stringify(change)).not.toContain('Local sample only');
    rows.unmount();
  });
  it('renders an image kept in local preview state without publishing it', async () => {
    const id = 'image-demo', base64 = 'iVBORw0KGgo=';
    const fetch = vi.fn(async (url: string) => url.endsWith('/test') ? { ok: true, json: async () => ({ ok: true, status: 200, durationMs: 1, contentType: 'image/png', bytes: 8, image: { mimeType: 'image/png', base64 } }) } : { ok: true, json: async () => ({ revision: 1, connections: [], requests: [{ ...requestDraft('demo-api'), id, name: 'Demo Items' }] }) });
    vi.stubGlobal('fetch', fetch); await openRequest();
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep as sample' })).toBeTruthy());
    const context = { mode: 'use', env: {}, house: {}, overlay: emptyOverlay, run: vi.fn(), store: {}, previous: new Map() } as never;
    const remote = { ...node, props: { ...node.props, image: { ...node.props.image, requestId: id } } };
    const view = render(<div data-testid="remote"><RenderCtx.Provider value={context}><RemoteImageNode node={remote}/></RenderCtx.Provider></div>);
    expect(view.container.querySelector('[data-testid="remote"] img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Keep as sample' }));
    expect(view.container.querySelector('[data-testid="remote"] img')?.getAttribute('src')).toBe(`data:image/png;base64,${base64}`);
  });
  it('requires fresh confirmation for every write and never sends a persistent flag', async () => {
    const fetch = fetchBroker();
    await openRequest();
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'POST' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    expect(runCalls(fetch)).toHaveLength(0);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('POST'); expect(dialog.textContent).toContain('Demo Items'); expect(dialog.textContent).toContain('api.example.invalid');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull(); expect(runCalls(fetch)).toHaveLength(0);
    for (let index = 1; index <= 2; index++) {
      fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm POST' }));
      await waitFor(() => expect(runCalls(fetch)).toHaveLength(index));
      expect(JSON.parse(runCalls(fetch)[index - 1][1]!.body as string).confirmWrite).toBe(true);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    }
  });
  it('blocks invalid parameters and body before running or opening confirmation', async () => {
    const fetch = fetchBroker(); await openRequest();
    const params = screen.getAllByLabelText('Parameters (JSON)', { selector: 'textarea' }).at(-1)!;
    const body = screen.getByLabelText('Body (JSON)', { selector: 'textarea' });
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'POST' } });
    fireEvent.change(params, { target: { value: '[]' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    expect(screen.getByRole('alert').textContent).toBe('Parameters must be a JSON object.');
    expect(screen.queryByRole('alertdialog')).toBeNull(); expect(runCalls(fetch)).toHaveLength(0);
    fireEvent.change(params, { target: { value: '{' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    expect(screen.getByRole('alert').textContent).toBe('Parameters must be valid JSON.');
    fireEvent.change(params, { target: { value: '{}' } }); fireEvent.change(body, { target: { value: '{' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Test' }));
    expect(screen.getByRole('alert').textContent).toBe('Body must be valid JSON.');
    expect(screen.queryByRole('alertdialog')).toBeNull(); expect(runCalls(fetch)).toHaveLength(0);
  });
  it('authors HTTP form body and photo upload exclusively, offering upload only for onCapture operations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ requests: [] }) }));
    const base = JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8')).document as CompositionDocument;
    const node = base.pages[2].components[0];
    if (node.type !== 'form' || !('flow' in node.props)) throw new Error('expected form');
    const flow = node.props.flow as FormFlow;
    flow.operations![0] = { ...flow.operations![0], service: undefined, http: { type: 'http-request', requestId: 'demo-items' } };
    flow.steps[0].groups[0].fields = [{ id: 'photo', label: 'Photo', control: 'camera', camera: { type: 'photo', maxSide: 1024, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'save' }] } }];
    const draft = createDraft(base);
    const path = ['pages', 2, 'components', 0, 'props', 'flow', 'operations', 0];
    const renderOperation = () => render(<RowsProvider value={{ document: base, onChange: vi.fn(), onError: vi.fn() }}><OperationPage draft={draft} flow={flow} nodeId="form-flow-fixture" path={path}/></RowsProvider>);
    renderOperation();
    const choose = async (name: string) => {
      const trigger = screen.getByRole('combobox', { name: 'HTTP body' });
      await act(async () => { fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' }); fireEvent.mouseDown(trigger); fireEvent.click(trigger); });
      const option = await screen.findByRole('option', { name });
      await act(async () => { fireEvent.pointerDown(option, { pointerType: 'mouse' }); fireEvent.click(option); });
    };
    await choose('JSON body');
    const body = screen.getByLabelText('Body (operand JSON)');
    fireEvent.change(body, { target: { value: '{"type":"read","from":{"type":"draft","key":"title"},"as":"string","missing":"unavailable"}' } });
    fireEvent.blur(body);
    let operation = (draft.get().pages[2].components[0] as typeof node & { props: { flow: FormFlow } }).props.flow.operations![0];
    expect(operation.http).toMatchObject({ body: { type: 'read', from: { type: 'draft', key: 'title' } } });
    await choose('Photo upload');
    operation = (draft.get().pages[2].components[0] as typeof node & { props: { flow: FormFlow } }).props.flow.operations![0];
    expect(operation.http).toEqual({ type: 'http-request', requestId: 'demo-items', upload: true });
    await choose('None');
    operation = (draft.get().pages[2].components[0] as typeof node & { props: { flow: FormFlow } }).props.flow.operations![0];
    expect(operation.http).toEqual({ type: 'http-request', requestId: 'demo-items' });
  });
  it('draws remote-image aspect and a11y, and simulates an HTTP tap', () => {
    const context = { mode: 'use', env: {}, house: {}, overlay: emptyOverlay, run: vi.fn(), store: {}, previous: new Map() } as never;
    const view = render(<RenderCtx.Provider value={context}><RemoteImageNode node={node}/></RenderCtx.Provider>);
    expect(screen.getByRole('img', { name: 'Preview image' })).toBeTruthy();
    expect((view.container.firstElementChild as HTMLElement).style.aspectRatio).toBe('1 / 0.78');
    expect((view.container.firstElementChild as HTMLElement).style.borderRadius).toBe('22px');
    const action = { type: 'http-request' as const, requestId: 'demo-items', params: {} };
    expect(planAction(action, { document: { dataSources: [] }, house: houseFrom({ states: [] }), overlay: emptyOverlay })).toEqual({ kind: 'simulate-http', simulated: 'HTTP request: demo-items', simulateHttp: 'demo-items' });
  });
});
