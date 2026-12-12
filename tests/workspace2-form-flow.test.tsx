// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import { valueAt, type EditorPath } from '../src/composition-editor';
import type { FormFlow } from '../src/shared/composition/form-flow';
import { isFlowFormProps, type CompositionDocument, type ProviderFormProps } from '../src/shared/composition/schema';
import { resetAdvancedFold } from '../src/workspace2/AdvancedFold';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';
import { resetSamples } from '../src/workspace2/data/samples';
import { RowsProvider } from '../src/workspace2/rowsContext';
import { createDraft, useDraftDocument, type Draft } from '../src/workspace2/editors/draft';
import { formFlowTokenGroups } from '../src/workspace2/expr/tokens';
import {
  addDraftKey, addStep, deleteDraftKey, providerFlow, renameDraftKey,
} from '../src/workspace2/flow-form/flowModel';
import ActionList from '../src/workspace2/flow-form/ActionList';
import FieldPage from '../src/workspace2/flow-form/FieldPage';
import FlowPages from '../src/workspace2/flow-form/FlowPages';
import OperationPage from '../src/workspace2/flow-form/OperationPage';
import StepPage from '../src/workspace2/flow-form/StepPage';
import { flowSampleVariants, keepFlowSample } from '../src/workspace2/flow-form/sampleVariants';

const minimal = () => JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8'))
  .document.pages[2].components[0].props.flow as FormFlow;



const documentFixture = () => JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8'))
  .document as CompositionDocument;
const formNodePath: EditorPath = ['pages', 2, 'components', 0];
const flowPath: EditorPath = [...formNodePath, 'props', 'flow'];
const flowAt = (document: CompositionDocument) => valueAt(document, flowPath) as FormFlow;

function DraftSurface({ draft, children }: { draft: Draft; children: (document: CompositionDocument) => ReactNode }) {
  const document = useDraftDocument(draft);
  return <RowsProvider value={{ document, onChange: next => draft.set(next), onError: () => {} }}>
    {children(document)}
  </RowsProvider>;
}

async function chooseMenu(trigger: HTMLElement, option: string) {
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });
    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
  });
  const item = await waitFor(() => {
    const list = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
    if (!list) throw new Error('Menu did not open');
    const found = within(list).getAllByRole('option').find(entry => entry.textContent === option);
    if (!found) throw new Error(`No option ${option}`);
    return found;
  });
  await act(async () => {
    fireEvent.pointerDown(item, { pointerType: 'mouse' });
    fireEvent.click(item);
  });
}


beforeEach(() => { localStorage.clear(); resetSamples(); resetAdvancedFold(); });
afterEach(cleanup);

describe('form-flow workspace model', () => {
  it('converts provider fields into one editable step and keeps the provider as fallback', () => {
    const provider: ProviderFormProps = {
      providerId: 'inventory-edit', saveLabel: 'Save Item', selectionOnly: false,
      fields: [
        { key: 'name', label: 'Name', control: 'text' },
        { key: 'quantity', label: 'Quantity', control: 'number' },
        { key: 'prepared', label: 'Prepared', control: 'toggle' },
      ],
    };
    const props = providerFlow(provider);
    expect('flow' in props && props.flow).toMatchObject({
      draft: [{ key: 'name', kind: 'text' }, { key: 'quantity', kind: 'number' }, { key: 'prepared', kind: 'boolean' }],
      steps: [{ id: 'details' }],
      submit: { operation: 'submit' },
    });
    expect('fallback' in props && props.fallback).toEqual(provider);
  });

  it('renames every draft binding and reference while preserving literal copy', () => {
    const flow = minimal();
    flow.steps[0].primary.do.unshift({ type: 'set', key: 'title', value: { type: 'clear' } });
    flow.steps[0].groups[0].fields[0].visibleWhen = { type: 'touched', key: 'title' };
    flow.operations![0].failureText = {
      type: 'format', pattern: 'Could not save {name}; title stays literal.',
      args: { name: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' } },
    };
    const renamed = renameDraftKey(flow, 'title', 'name');
    expect(renamed.draft[0].key).toBe('name');
    expect(renamed.steps[0].groups[0].fields[0].key).toBe('name');
    expect(renamed.steps[0].primary.do[0]).toMatchObject({ type: 'set', key: 'name' });
    expect(renamed.steps[0].groups[0].fields[0].visibleWhen).toEqual({ type: 'touched', key: 'name' });
    expect(JSON.stringify(renamed.operations)).toContain('"key":"name"');
    expect(JSON.stringify(renamed.operations)).toContain('title stays literal');
  });

  it('refuses deletion while uses remain and deletes an unreferenced key', () => {
    const flow = minimal();
    const blocked = deleteDraftKey(flow, 'title');
    expect(blocked.flow).toBe(flow);
    expect(blocked.uses.map(item => item.label)).toContain('Field binding');
    const withUnused = addDraftKey(flow);
    const unused = withUnused.draft.at(-1)!.key;
    const removed = deleteDraftKey(withUnused, unused);
    expect(removed.uses).toEqual([]);
    expect(removed.flow.draft.some(item => item.key === unused)).toBe(false);
  });

  it('opens Advanced with a draft-key submit requirement without crashing', () => {
    const copy = JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8')).document as CompositionDocument;
    const form = copy.pages[2].components[0];
    if (form.type !== 'form' || !isFlowFormProps(form.props)) throw new Error('expected flow form');
    form.props.flow.submit.requires = {
      type: 'exists', value: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' },
    };
    form.props.flow.submit.requiresText = { type: 'literal', value: 'Title is required.' };
    const entry = [...buildDocumentIndex(copy).entries.values()].find(item => item.node?.id === form.id)!;
    render(<PropertiesPanel ws={Project.workspace(copy, { kind: 'node', key: entry.key, path: entry.path })}
      onClose={() => {}} onOpenProject={() => {}} onError={() => {}}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    fireEvent.click(screen.getByRole('button', { name: /Form Flow/ }));
    const requires = screen.getByRole('button', { name: /Requires: Title has a value\./ });
    fireEvent.click(requires);
    expect(screen.getByTestId('condition-editor')).toBeTruthy();
    fireEvent.click(screen.getByTestId('condition-row').querySelector('button')!);
    expect(screen.getAllByText('has a value')).toHaveLength(2);
  });

  it('adds a reachable step and keeps the terminal action last', () => {
    const flow = addStep(minimal());
    expect(flow.steps).toHaveLength(2);
    expect(flow.steps[0].primary.do.at(-1)).toEqual({ type: 'next' });
    expect(flow.steps[1].primary.do.at(-1)).toEqual({ type: 'submit' });
  });
});

describe('form-flow scoped tokens and samples', () => {
  it('offers Form, Results and Step token groups', () => {
    const flow = minimal();
    const rows = formFlowTokenGroups(flow, { save: [{ title: 'Sample', nested: { count: 2 } }] });
    expect(rows.filter(row => row.group === 'form').map(row => row.label)).toEqual(['title']);
    expect(rows.filter(row => row.group === 'results').map(row => row.label)).toEqual([
      'save · title', 'save · nested > count',
    ]);
    expect(rows.filter(row => row.group === 'step').map(row => row.label)).toEqual(['Step Number', 'Step Count', 'Step Id']);
  });

  it('stores up to four variants through the existing samples API keyspace', () => {
    expect(keepFlowSample('scan-item', 'resolve', [
      { name: 'Found', json: { found: true } }, { name: 'Missing', json: { found: false } },
    ])).toBe(true);
    expect(flowSampleVariants('scan-item', 'resolve')).toEqual([
      { name: 'Found', json: { found: true } }, { name: 'Missing', json: { found: false } },
    ]);
  });
});


describe('form-flow inspector controls', () => {
  it('edits exit policies without clobbering other exit fields or confirm copy', async () => {
    const document = documentFixture();
    flowAt(document).exit = {
      whileBusy: 'cancel', withChanges: 'discard',
      confirm: { title: 'Keep waiting?', message: 'Work is still running.', confirmLabel: 'Keep Open' },
    };
    const draft = createDraft(document);
    render(<DraftSurface draft={draft}>{() => <FlowPages draft={draft} nodePath={formNodePath}/>}</DraftSurface>);
    const exit = screen.getByRole('region', { name: 'Exit' });

    await chooseMenu(within(exit).getByRole('combobox', { name: 'Exit with changes' }), 'Ask to Discard');
    await chooseMenu(within(exit).getByRole('combobox', { name: 'Exit while busy' }), 'Confirm');
    fireEvent.change(within(exit).getByLabelText('Title'), { target: { value: 'Stop this flow?' } });
    fireEvent.change(within(exit).getByLabelText('Message'), { target: { value: 'A change is still in flight.' } });
    fireEvent.change(within(exit).getByLabelText('Confirm Label'), { target: { value: 'Close' } });

    expect(flowAt(draft.get()).exit).toEqual({
      whileBusy: 'confirm', withChanges: 'confirm',
      confirm: { title: 'Stop this flow?', message: 'A change is still in flight.', confirmLabel: 'Close' },
    });
  });

  it('edits set, run, cancel and goto action parameters inline', async () => {
    const document = documentFixture();
    const flow = flowAt(document);
    flow.draft.push({ key: 'enabled', kind: 'boolean' });
    flow.operations!.push({ ...flow.operations![0], id: 'archive' });
    flow.steps.push({ ...structuredClone(flow.steps[0]), id: 'review' });
    flow.steps[0].primary.do = [
      { type: 'set', key: 'title', value: { type: 'clear' } },
      { type: 'run', operation: 'save' },
      { type: 'cancel', operation: 'save' },
      { type: 'goto', step: 'review' },
    ];
    const draft = createDraft(document);
    render(<DraftSurface draft={draft}>{current => {
      const shown = flowAt(current);
      return <ActionList draft={draft} path={[...flowPath, 'steps', 0, 'primary', 'do']}
        actions={shown.steps[0].primary.do} operations={shown.operations?.map(item => item.id)}
        steps={shown.steps.map(item => item.id)} draftKeys={shown.draft.map(item => item.key)} draftDefs={shown.draft}/>;
    }}</DraftSurface>);

    await chooseMenu(screen.getByRole('combobox', { name: 'Draft Key' }), 'enabled');
    await chooseMenu(screen.getByRole('combobox', { name: 'Value Mode' }), 'Fixed Value');
    await chooseMenu(screen.getByRole('combobox', { name: 'Value' }), 'Yes');
    expect(flowAt(draft.get()).steps[0].primary.do[0]).toEqual({
      type: 'set', key: 'enabled', value: { type: 'operand', value: { type: 'literal', value: true } },
    });

    await chooseMenu(screen.getByRole('combobox', { name: 'Value Mode' }), 'Today');
    await chooseMenu(screen.getByRole('combobox', { name: 'Offset' }), 'Days');
    fireEvent.change(screen.getByLabelText('Offset Amount'), { target: { value: '2' } });
    const operations = screen.getAllByRole('combobox', { name: 'Operation' });
    await chooseMenu(operations[0], 'archive');
    await chooseMenu(screen.getAllByRole('combobox', { name: 'Operation' })[1], 'archive');
    await chooseMenu(screen.getByRole('combobox', { name: 'Step' }), 'review');

    expect(flowAt(draft.get()).steps[0].primary.do).toEqual([
      { type: 'set', key: 'enabled', value: { type: 'today', add: { days: 2 } } },
      { type: 'run', operation: 'archive' },
      { type: 'cancel', operation: 'archive' },
      { type: 'goto', step: 'review' },
    ]);
  });

  it('edits submit completion copy and mode', async () => {
    const document = documentFixture();
    const draft = createDraft(document);
    render(<DraftSurface draft={draft}>{() => <FlowPages draft={draft} nodePath={formNodePath}/>}</DraftSurface>);

    fireEvent.click(screen.getByRole('button', { name: 'Add Done Message' }));
    fireEvent.change(screen.getByLabelText('Done Message'), { target: { value: 'The form is saved.' } });
    await chooseMenu(screen.getByRole('combobox', { name: 'Completion' }), 'Show Done');

    expect(flowAt(draft.get()).submit.done).toEqual({
      mode: 'confirm', title: { type: 'literal', value: 'Done' },
      message: { type: 'literal', value: 'The form is saved.' },
    });
  });

  it('keeps a button valid when its control and role change', async () => {
    const document = documentFixture();
    const draft = createDraft(document);
    const fieldPath: EditorPath = [...flowPath, 'steps', 0, 'groups', 0, 'fields', 0];
    render(<DraftSurface draft={draft}>{current => <FieldPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={fieldPath}/>}</DraftSurface>);

    await chooseMenu(screen.getByRole('combobox', { name: 'Control' }), 'button');
    await chooseMenu(screen.getByRole('combobox', { name: 'Role' }), 'Destructive');

    expect(flowAt(draft.get()).steps[0].groups[0].fields[0]).toMatchObject({
      id: 'button1', control: 'button', role: 'destructive', do: [{ type: 'submit' }],
    });
    expect(flowAt(draft.get()).steps[0].groups[0].fields[0].key).toBeUndefined();
  });

  it('edits photo shutter copy and capture actions', async () => {
    const document = documentFixture();
    const flow = flowAt(document);
    flow.operations!.push({ ...flow.operations![0], id: 'archive' });
    flow.steps[0].groups[0].fields[0] = {
      id: 'photo', label: 'Photo', control: 'photo-capture', capture: {
        maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'save' }],
      },
    };
    const draft = createDraft(document);
    const fieldPath: EditorPath = [...flowPath, 'steps', 0, 'groups', 0, 'fields', 0];
    render(<DraftSurface draft={draft}>{current => <FieldPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={fieldPath}/>}</DraftSurface>);

    fireEvent.change(screen.getByLabelText('Shutter Label'), { target: { value: 'Take Photo' } });
    await chooseMenu(screen.getByRole('combobox', { name: 'Operation' }), 'archive');

    expect(flowAt(draft.get()).steps[0].groups[0].fields[0].capture).toEqual({
      maxSide: 1600, quality: 0.8, shutterLabel: 'Take Photo', onCapture: [{ type: 'run', operation: 'archive' }],
    });
  });

  it('keeps at least one scanner symbology and exposes armed conditions', () => {
    const document = documentFixture();
    flowAt(document).steps[0].groups[0].fields[0] = {
      key: 'title', label: 'Scan', control: 'barcode-scanner', scanner: {
        symbologies: ['ean-13'], cooldownMs: 800, onValue: [],
      },
    };
    const draft = createDraft(document);
    const fieldPath: EditorPath = [...flowPath, 'steps', 0, 'groups', 0, 'fields', 0];
    render(<DraftSurface draft={draft}>{current => <FieldPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={fieldPath}/>}</DraftSurface>);
    const ean = screen.getByRole('switch', { name: 'ean-13' }) as HTMLInputElement;

    fireEvent.click(ean);
    expect(ean.checked).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'qr' }));
    fireEvent.click(ean);
    expect(flowAt(draft.get()).steps[0].groups[0].fields[0].scanner?.symbologies).toEqual(['qr']);
    expect(screen.getByRole('button', { name: /Armed When: Always/ })).toBeTruthy();
  });

  it('edits operation busy copy and exit-while-busy policy', async () => {
    const document = documentFixture();
    flowAt(document).operations![0].busyText = { type: 'literal', value: 'Saving...' };
    const draft = createDraft(document);
    const path: EditorPath = [...flowPath, 'operations', 0];
    render(<DraftSurface draft={draft}>{current => <OperationPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={path}/>}</DraftSurface>);

    fireEvent.change(screen.getByLabelText('Busy Text'), { target: { value: 'Please wait...' } });
    await chooseMenu(screen.getByRole('combobox', { name: 'Exit While Busy' }), 'Confirm');

    expect(flowAt(draft.get()).operations![0]).toMatchObject({
      busyText: { type: 'literal', value: 'Please wait...' }, exitWhileBusy: 'confirm',
    });
    expect(flowAt(draft.get()).exit?.confirm).toEqual({
      title: 'Stop Waiting?', message: 'The operation may still finish.', confirmLabel: 'Stop',
    });
    await chooseMenu(screen.getByRole('combobox', { name: 'Operation mode' }), 'Background');
    expect(flowAt(draft.get()).operations![0].exitWhileBusy).toBeUndefined();
    expect(screen.queryByRole('combobox', { name: 'Exit While Busy' })).toBeNull();
  });

  it('reorders actions with Move Up and Move Down', async () => {
    const document = documentFixture();
    flowAt(document).steps[0].primary.do = [
      { type: 'set', key: 'title', value: { type: 'clear' } },
      { type: 'run', operation: 'submit' },
      { type: 'submit' },
    ];
    const draft = createDraft(document);
    const path: EditorPath = [...flowPath, 'steps', 0, 'primary', 'do'];
    render(<DraftSurface draft={draft}>{current => <ActionList draft={draft} path={path}
      actions={flowAt(current).steps[0].primary.do} stepAction operations={['submit']} steps={['details']} draftKeys={['title']}
      draftDefs={flowAt(current).draft}/>}</DraftSurface>);

    fireEvent.click(screen.getByRole('button', { name: 'More for Set title' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move Down' }));
    expect(flowAt(draft.get()).steps[0].primary.do.map(a => a.type)).toEqual(['run', 'set', 'submit']);

    fireEvent.click(screen.getByRole('button', { name: 'More for Set title' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move Up' }));
    expect(flowAt(draft.get()).steps[0].primary.do.map(a => a.type)).toEqual(['set', 'run', 'submit']);
  });

  it('creates a valid non-contradictory secondary action on Add Secondary Action', () => {
    const document = documentFixture();
    flowAt(document).steps.push({
      id: 'review',
      groups: [{ id: 'summary', fields: [{ key: 'title', label: 'Title', control: 'text' }] }],
      primary: { label: { type: 'literal', value: 'Save' }, do: [{ type: 'submit' }] },
    });
    const draft = createDraft(document);
    const step1Path: EditorPath = [...flowPath, 'steps', 1];
    render(<DraftSurface draft={draft}>{current => <StepPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={step1Path}/>}</DraftSurface>);

    fireEvent.click(screen.getByRole('button', { name: 'Add Secondary Action' }));
    expect(flowAt(draft.get()).steps[1].secondary).toEqual({
      label: { type: 'literal', value: 'Back' },
      do: [{ type: 'goto', step: 'details' }],
    });
  });

  it('edits primary and secondary step action copy and can remove secondary', () => {
    const document = documentFixture();
    flowAt(document).steps[0].secondary = {
      label: { type: 'literal', value: 'Skip' }, do: [{ type: 'goto', step: 'details' }],
    };
    const draft = createDraft(document);
    const path: EditorPath = [...flowPath, 'steps', 0];
    render(<DraftSurface draft={draft}>{current => <StepPage draft={draft} flow={flowAt(current)} nodeId="form-flow-fixture" path={path}/>}</DraftSurface>);

    fireEvent.change(screen.getByLabelText('Primary Label'), { target: { value: 'Next' } });
    fireEvent.change(screen.getByLabelText('Secondary Label'), { target: { value: 'Back' } });
    expect(flowAt(draft.get()).steps[0]).toMatchObject({
      primary: { label: { type: 'literal', value: 'Next' } },
      secondary: { label: { type: 'literal', value: 'Back' } },
    });
    expect(screen.getByRole('button', { name: /Primary Enable When: Always/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Secondary Enable When: Always/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Secondary Action' }));
    expect(flowAt(draft.get()).steps[0].secondary).toBeUndefined();
  });
});
