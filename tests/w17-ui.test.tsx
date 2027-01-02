// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextSubmit } from '../src/preview2/controls/BoundInputs';
import { BoundControlNode } from '../src/preview2/nodes/controls';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { emptyOverlay } from '../src/preview2/projections';
import { createSelectionStore } from '../src/preview2/selection-store';
import type { LegacyBoundControlNode } from '../src/shared/composition/schema';

afterEach(cleanup);
const context = (run = vi.fn()): RenderContext => ({ mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: emptyOverlay, field: () => undefined, local: () => undefined, run, store: createSelectionStore(), previous: new Map() });
const button = (surface: 'row' | 'tile' | 'key', hold = false): LegacyBoundControlNode => ({ id: 'key', title: 'Key', type: 'bound-control', layout: { span: 1 }, icon: { type: 'sf-symbol', name: 'power', rendering: 'canonical', unavailable: 'fallback' }, props: { kind: 'button', surface, unavailableText: 'Unavailable', ...(hold ? { holdRepeat: { initialDelayMs: 400, repeatIntervalMs: 150 } } : {}) }, action: { type: 'call-service', domain: 'remote', service: 'send_command' } });

describe('W17 Studio input parity', () => {
  it('keeps a text draft after failure and clears it after success', async () => {
    const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<TextSubmit config={{ placeholder: 'Text', submitLabel: 'Send', maxLength: 100 }} disabled={false} send={send}/>);
    const field = screen.getByRole('textbox');
    fireEvent.change(field, { target: { value: 'draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect((field as HTMLInputElement).value).toBe('draft');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect((field as HTMLInputElement).value).toBe(''));
  });
  it.each(['row', 'tile', 'key'] as const)('fires a held %s once for keyboard and not twice on pointer release', async surface => {
    const run = vi.fn();
    const view = render(<RenderCtx.Provider value={context(run)}><BoundControlNode node={button(surface, true)}/></RenderCtx.Provider>);
    const key = view.container.querySelector('button')!;
    fireEvent.click(key, { detail: 0 });
    expect(run).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(key);
    fireEvent.pointerUp(key);
    fireEvent.click(key, { detail: 1 });
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect(run).toHaveBeenCalledTimes(2);
  });
});
