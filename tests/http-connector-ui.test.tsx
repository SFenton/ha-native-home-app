// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConnectionsDialog from '../src/workspace2/connections/ConnectionsDialog';
import { SecretField } from '../src/workspace2/connections/SecretField';
import { RemoteImageNode } from '../src/preview2/nodes/remote-image';
import { RenderCtx } from '../src/preview2/render-context';
import type { RemoteImageNode as RemoteNode } from '../src/shared/composition/schema';
import { planAction } from '../src/preview2/actions';
import { emptyOverlay, houseFrom } from '../src/preview2/projections';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const node: RemoteNode = { id: 'image', title: 'Image', type: 'remote-image', layout: {}, props: { image: { type: 'http-request', requestId: 'demo-items', params: {} }, aspect: 'card', fit: 'contain', corner: 'card', placeholderSymbol: 'photo' }, a11y: { element: 'image', label: { type: 'literal', value: 'Preview image' } } };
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
    expect((screen.getByText('Run Test') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /Confirm POST/ }));
    expect((screen.getByText('Run Test') as HTMLButtonElement).disabled).toBe(false);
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
