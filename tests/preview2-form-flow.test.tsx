// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import type { FormFlow } from '../src/shared/composition/form-flow';
import { createPreviewFlowHost } from '../src/preview2/form-flow/previewHost';
import { formflowStory } from '../src/preview2/fixtures/formflow-story';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import type { Environment } from '../src/shared/composition/evaluator';

afterEach(() => { cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('form-flow preview', () => {
  it('walks the Add Item story through scan, capture, review and done', async () => {
    vi.useFakeTimers();
    const story = formflowStory();
    const form = story.document.pages[2].components[0] as CompositionNode;
    const document = {
      ...story.document, navigation: { ...story.document.navigation, tabs: [], initialPageId: story.document.pages[2].id, initialTabId: null },
      pages: [story.document.pages[2]], modals: [],
    } as CompositionDocument;
    render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(form.type).toBe('form');
    fireEvent.click(screen.getByTestId('scan.simulate'));
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Looking Up Product');
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.getByText(/Take a clear photo of the printed expiration date/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Read Expiration Date' }));
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Reading Expiration Date');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.getByRole('textbox', { name: 'Product Name' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.primary'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Adding Item');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.getByTestId('formflow.done').textContent).toContain('Item Added');
  });

  it('never makes an API call for an uncanned mutating service', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const service = ['script', 'change_house'].join('.');
    const flow: FormFlow = {
      draft: [{ key: 'name', kind: 'text' }],
      steps: [{ id: 'only', groups: [{ id: 'main', fields: [{ key: 'name', label: 'Name', control: 'text' }] }],
        primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }],
      operations: [{ id: 'save', kind: 'fire', service, data: [], timeoutSeconds: 1,
        mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } }],
      submit: { operation: 'save', done: { mode: 'dismiss', title: { type: 'literal', value: 'Done' } } },
    };
    const env: Environment = { read: () => ({ status: 'unavailable' }) };
    const host = createPreviewFlowHost({ flow, nodeId: 'mutating', env, delayMs: 0, fetcher });
    await expect(host.call({ service, data: {}, timeoutMs: 1_000, response: false })).resolves.toEqual({});
    expect(fetcher).not.toHaveBeenCalled();
  });
});
