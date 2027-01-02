// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import type { FormFlow } from '../src/shared/composition/form-flow';
import { createPreviewFlowHost } from '../src/preview2/form-flow/previewHost';
import { formflowStory, formflowStorySamples } from '../src/preview2/fixtures/formflow-story';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import type { Environment } from '../src/shared/composition/evaluator';

afterEach(() => { cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

const modalStory = () => {
  const story = formflowStory();
  const source = story.document.pages[2];
  const modal = { ...story.document.modals[0], id: 'add-item', title: 'Add Item', components: source.components };
  const document = {
    ...story.document, navigation: { ...story.document.navigation, tabs: [], initialTabId: null, initialPageId: source.id },
    pages: [source], modals: [modal],
  } as CompositionDocument;
  return { document, house: story.house };
};

describe('form-flow preview', () => {
  it('renders typed repeating row controls and honors row visibility and enablement', () => {
    const story = formflowStory(), page = structuredClone(story.document.pages[2]);
    const node = page.components[0] as Extract<CompositionNode, { type: 'form' }>;
    if (!('flow' in node.props) || !node.props.flow || !('steps' in node.props.flow)) throw new Error('expected flow');
    const flow = node.props.flow;
    flow.draft = [{ key: 'rows', kind: 'records', maxItems: 3, fields: [{ key: 'show', kind: 'boolean' }, { key: 'amount', kind: 'number' }, { key: 'day', kind: 'date' }, { key: 'time', kind: 'time' }, { key: 'choice', kind: 'choice', options: [{ value: 'one', label: 'One' }] }, { key: 'days', kind: 'weekdays' }] }];
    const condition = { type: 'compare' as const, op: 'eq' as const, left: { type: 'item' as const, path: ['show'] }, right: { type: 'literal' as const, value: true } };
    flow.steps = [{ id: 'rows', groups: [{ id: 'main', fields: [{ key: 'rows', label: 'Rows', control: 'repeating-group', repeat: { itemTitle: 'Row {n}', addLabel: 'Add Row', removeLabel: 'Remove', fields: [{ key: 'show', label: 'Show', control: 'toggle' }, { key: 'amount', label: 'Amount', control: 'number', visibleWhen: condition }, { key: 'day', label: 'Day', control: 'date' }, { key: 'time', label: 'Time', control: 'time', enabledWhen: condition }, { key: 'choice', label: 'Choice', control: 'choice' }, { key: 'days', label: 'Days', control: 'weekday-select' }] } }] }], primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }];
    const document = { ...story.document, navigation: { ...story.document.navigation, tabs: [], initialPageId: page.id, initialTabId: null }, pages: [page], modals: [] } as CompositionDocument;
    render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: page.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={story.house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Add Row' }));
    expect(screen.queryByRole('spinbutton', { name: 'Amount' })).toBeNull();
    expect(screen.getByLabelText('Day').getAttribute('type')).toBe('date');
    expect(screen.getByLabelText('Time').getAttribute('type')).toBe('time');
    expect((screen.getByLabelText('Time') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Choice' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Show' }));
    expect(screen.getByRole('spinbutton', { name: 'Amount' })).toBeTruthy();
    expect((screen.getByLabelText('Time') as HTMLInputElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'monday' }));
    expect(screen.getByRole('button', { name: 'monday' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('shows per-file upload failures and retries only failed files', async () => {
    const story = formflowStory(), page = structuredClone(story.document.pages[2]);
    const node = page.components[0] as Extract<CompositionNode, { type: 'form' }>;
    if (!('flow' in node.props) || !node.props.flow || !('steps' in node.props.flow)) throw new Error('expected flow');
    node.props.flow.steps = [{ id: 'upload', groups: [{ id: 'main', fields: [{ id: 'files', label: 'Files', control: 'attachments', attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', operation: 'upload' } }] }], primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }];
    node.props.flow.operations = [{ id: 'upload', kind: 'response', http: { type: 'http-request', requestId: 'demo', upload: true }, data: [], timeoutSeconds: 5, mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } }, { id: 'save', kind: 'fire', service: 'studio.save', data: [{ key: 'files', uploads: 'files' }], timeoutSeconds: 5, mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } }];
    node.props.flow.submit.operation = 'save';
    delete node.props.flow.submit.requires;
    delete node.props.flow.submit.requiresText;
    const document = { ...story.document, navigation: { ...story.document.navigation, tabs: [], initialPageId: page.id, initialTabId: null }, pages: [page], modals: [] } as CompositionDocument;
    const calls: string[] = [];
    render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: page.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false} house={story.house} overlay={emptyOverlay} onOverlayChange={vi.fn()} formFlowHttp={async op => { calls.push(op.upload?.filename ?? ''); if (op.upload?.filename === 'bad.png' && calls.filter(name => name === 'bad.png').length === 1) throw new Error('failed'); return { id: op.upload?.filename ?? '' }; }}/>);
    const file = (name: string) => ({ name, type: 'image/png', arrayBuffer: async () => new Uint8Array([1]).buffer });
    fireEvent.change(screen.getByLabelText('Files'), { target: { files: [file('good.png'), file('bad.png')] } });
    await waitFor(() => expect(screen.getByText('bad.png')).toBeTruthy());
    await act(async () => { fireEvent.click(screen.getByTestId('formflow.primary')); await Promise.resolve(); await Promise.resolve(); });
    await waitFor(() => expect(calls).toEqual(['good.png', 'bad.png']));
    expect(calls).toEqual(['good.png', 'bad.png']);
    expect(screen.getByText('Upload failed')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry bad.png' })); await Promise.resolve(); await Promise.resolve(); });
    expect(calls).toEqual(['good.png', 'bad.png', 'bad.png']);
    expect(screen.queryByText('Upload failed')).toBeNull();
  });
  it('keeps a new preview session active under StrictMode effect replay', () => {
    vi.useFakeTimers();
    const story = formflowStory();
    const document = {
      ...story.document, navigation: { ...story.document.navigation, tabs: [], initialTabId: null },
      pages: [story.document.pages[2]], modals: [],
    } as CompositionDocument;
    render(<StrictMode><Preview2 document={document} mode="use" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/></StrictMode>);
    fireEvent.click(screen.getByTestId('formCamera.simulate'));
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Looking Up Product');
  });

  it('walks the Add Item story through scan, capture, review and done', async () => {
    vi.useFakeTimers();
    const story = formflowStory();
    const form = story.document.pages[2].components[0] as CompositionNode;
    const document = {
      ...story.document, navigation: { ...story.document.navigation, tabs: [], initialPageId: story.document.pages[2].id, initialTabId: null },
      pages: [story.document.pages[2]], modals: [],
    } as CompositionDocument;
    const { rerender } = render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(form.type).toBe('form');
    fireEvent.click(screen.getByTestId('formCamera.simulate'));
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Looking Up Product');
    rerender(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={{ ...story.house }} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Looking Up Product');
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(screen.getByTestId('formflow.status').textContent).toContain('Found Garden Tomatoes.');
    expect(screen.getByTestId('formflow.status').querySelector('svg')).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.getByText(/Take a clear photo of the printed expiration date/)).toBeTruthy();
    expect(screen.queryByText(/^Step \d+ of \d+$/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Read Expiration Date' }));
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Reading Expiration Date');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.getByRole('textbox', { name: 'Product Name' })).toBeTruthy();
    expect(screen.getByTestId('formflow.back')).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.back'));
    expect(screen.getByRole('button', { name: 'Read Expiration Date' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.primary'));
    const quantity = screen.getByRole('spinbutton', { name: 'Quantity' }) as HTMLInputElement;
    fireEvent.change(quantity, { target: { value: '4' } });
    fireEvent.change(quantity, { target: { value: '' } });
    expect(quantity.value).toBe('');
    fireEvent.click(screen.getByTestId('formflow.primary'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByTestId('formflow.busy').textContent).toContain('Adding Item');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.getByTestId('formflow.completion').textContent).toContain('Item Added');
    expect(screen.getByTestId('formflow.completion').querySelector('.sh-flow-completion-mark')).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.done'));
    expect(screen.queryByTestId('formflow.completion')).toBeNull();
    rerender(<Preview2 document={document} mode="edit" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const edited = structuredClone(document);
    const editedForm = edited.pages[0].components[0] as CompositionNode;
    if (editedForm.type !== 'form' || !editedForm.props.flow || !('draft' in editedForm.props.flow))
      throw new Error('expected flow form');
    editedForm.props.flow.draft.push({ key: 'edited', kind: 'text' });
    editedForm.props.flow.steps[0].groups[0].fields.push({ key: 'edited', label: 'Edited field', control: 'text' });
    rerender(<Preview2 document={edited} mode="edit" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(screen.getByRole('textbox', { name: 'Edited field' })).toBeTruthy();
  });

  it('restarts without crashing when the flow removes the current step', async () => {
    vi.useFakeTimers();
    const story = formflowStory();
    const document = {
      ...story.document, navigation: { ...story.document.navigation, tabs: [], initialPageId: story.document.pages[2].id, initialTabId: null },
      pages: [story.document.pages[2]], modals: [],
    } as CompositionDocument;
    const props = { mode: 'use' as const, surface: { kind: 'page' as const, id: story.document.pages[2].id },
      onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false,
      house: story.house, formFlowSamples: formflowStorySamples, overlay: emptyOverlay, onOverlayChange: vi.fn() };
    const { rerender } = render(<Preview2 document={document} {...props}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Manually Enter Name' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Product Name' }), { target: { value: 'Loose Tomatoes' } });
    fireEvent.click(screen.getByTestId('formflow.primary'));
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(screen.getByRole('button', { name: 'Read Expiration Date' })).toBeTruthy();

    const edited = structuredClone(document);
    const form = edited.pages[0].components[0] as CompositionNode;
    if (form.type !== 'form' || !form.props.flow || !('draft' in form.props.flow)) throw new Error('expected flow form');
    form.props.flow.steps.splice(1, 1);
    expect(() => rerender(<Preview2 document={edited} {...props}/>)).not.toThrow();
    expect(screen.getByRole('button', { name: 'Manually Enter Name' })).toBeTruthy();
  });

  it('guards Close after a flow edit and closes only after discard confirmation', () => {
    const { document, house } = modalStory();
    const onSurfaceChange = vi.fn();
    render(<Preview2 document={document} mode="use" surface={{ kind: 'modal', id: 'add-item' }}
      onSurfaceChange={onSurfaceChange} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Manually Enter Name' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText('Discard Changes?')).toBeTruthy();
    expect(onSurfaceChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onSurfaceChange).toHaveBeenCalled();
  });

  it('uses sheet chrome for leading navigation and the final submit action', () => {
    const { document, house } = modalStory();
    render(<Preview2 document={document} mode="use" surface={{ kind: 'modal', id: 'add-item' }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={house} formFlowSamples={formflowStorySamples} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Manually Enter Name' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Product Name' }), { target: { value: 'Loose Tomatoes' } });
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByTestId('formflow.back')).toBeTruthy();
    fireEvent.click(screen.getByTestId('formflow.primary'));
    const add = screen.getByTestId('formflow.primary');
    expect(add.textContent).toBe('Add Item');
    expect(add.closest('.sh-sheet-bar')).toBeTruthy();
  });

  it('shows requires copy, number clearing and a selected date preset without invented step copy', async () => {
    const story = formflowStory();
    const form = story.document.pages[2].components[0] as CompositionNode;
    if (form.type !== 'form') throw new Error('expected form');
    const service = ['script', 'save'].join('.');
    form.props = { flow: {
      draft: [{ key: 'quantity', kind: 'number', initial: { type: 'literal', value: 2 } }, { key: 'expiry', kind: 'date' }],
      steps: [{ id: 'details', groups: [{ id: 'main', fields: [
        { key: 'quantity', label: 'Quantity', control: 'number' },
        { id: 'expiryQuick', key: 'expiry', label: 'Expires In', control: 'date-presets', presets: [
          { label: '3 Days', add: { days: 3 } },
        ] },
      ] }], primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] } }],
      operations: [{ id: 'save', kind: 'fire', service, data: [], timeoutSeconds: 5,
        mode: 'blocking', failureText: { type: 'literal', value: 'Failed' } }],
      submit: { operation: 'save', requires: { type: 'exists', value: { type: 'read', from: { type: 'draft', key: 'quantity' }, as: 'number', missing: 'unavailable' } }, requiresText: { type: 'literal', value: 'Choose a required value.' },
        done: { mode: 'confirm', title: { type: 'literal', value: 'Done' } } },
    } };
    const document = {
      ...story.document, navigation: { ...story.document.navigation, tabs: [], initialTabId: null },
      pages: [story.document.pages[2]], modals: [],
    } as CompositionDocument;
    render(<Preview2 document={document} mode="use" surface={{ kind: 'page', id: story.document.pages[2].id }}
      onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={previewWindows[0]} bezel={false}
      house={story.house} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const quantity = screen.getByRole('spinbutton', { name: 'Quantity' }) as HTMLInputElement;
    fireEvent.change(quantity, { target: { value: '' } });
    expect(quantity.value).toBe('');
    const preset = screen.getByRole('button', { name: '3 Days' });
    fireEvent.click(preset);
    expect(preset.getAttribute('aria-pressed')).toBe('true');
    expect(preset.querySelector('svg')).toBeTruthy();
    expect(screen.queryByText(/^Step \d+ of \d+$/)).toBeNull();
    expect(screen.getByTestId('formflow.primary').hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByTestId('formflow.primary'));
    expect(screen.getByTestId('formflow.primary').hasAttribute('disabled')).toBe(false);
    expect(screen.getByTestId('formflow.status').textContent).toBe('Choose a required value.');
  });

  it('scopes equal-service samples by operation id', async () => {
    const service = 'fixture.shared';
    const flow: FormFlow = {
      draft: [],
      steps: [{ id: 'only', groups: [{ id: 'main', fields: [{ id: 'note', label: 'Note', control: 'note', value: { type: 'literal', value: 'Hi' } }] }],
        primary: { label: { type: 'literal', value: 'Run' }, do: [{ type: 'run', operation: 'first' }] } }],
      operations: [
        { id: 'first', kind: 'response', service, data: [], timeoutSeconds: 1, mode: 'background', failureText: { type: 'literal', value: 'Failed' } },
        { id: 'second', kind: 'response', service, data: [], timeoutSeconds: 1, mode: 'background', failureText: { type: 'literal', value: 'Failed' } },
      ], submit: { operation: 'first', done: { mode: 'confirm', title: { type: 'literal', value: 'Done' } } },
    };
    const env: Environment = { read: () => ({ status: 'unavailable' }) };
    const host = createPreviewFlowHost({ flow, nodeId: 'same-service', env, delayMs: 0, canned: {
      first: [{ name: 'Default', json: { which: 'first' } }], second: [{ name: 'Default', json: { which: 'second' } }],
    } });
    await expect(host.call({ id: 'first', service, data: {}, timeoutMs: 1_000, response: true })).resolves.toEqual({ which: 'first' });
    await expect(host.call({ id: 'second', service, data: {}, timeoutMs: 1_000, response: true })).resolves.toEqual({ which: 'second' });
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
    await expect(host.call({ id: 'save', service, data: {}, timeoutMs: 1_000, response: false })).resolves.toEqual({});
    expect(fetcher).not.toHaveBeenCalled();
  });
});
