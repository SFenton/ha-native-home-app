// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import type { FormFlow } from '../src/shared/composition/form-flow';
import { isFlowFormProps, type CompositionDocument, type ProviderFormProps } from '../src/shared/composition/schema';
import { resetAdvancedFold } from '../src/workspace2/AdvancedFold';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import { Project } from './support/workspace2-surfaces';
import { resetSamples } from '../src/workspace2/data/samples';
import { formFlowTokenGroups } from '../src/workspace2/expr/tokens';
import {
  addDraftKey, addStep, deleteDraftKey, providerFlow, renameDraftKey,
} from '../src/workspace2/flow-form/flowModel';
import { flowSampleVariants, keepFlowSample } from '../src/workspace2/flow-form/sampleVariants';

const minimal = () => JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-minimal.json', 'utf8'))
  .document.pages[2].components[0].props.flow as FormFlow;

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
    const copy = JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-minimal.json', 'utf8')).document as CompositionDocument;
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
