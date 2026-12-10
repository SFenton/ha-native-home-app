// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { FORM_PRESENTATION_CAPABILITY } from '../src/shared/composition/form-presentation';
import { CompositionValidationError } from '../src/shared/composition/json';
import { isFlowFormProps, type CompositionDocument, type CompositionNode, type ProviderFormProps } from '../src/shared/composition/schema';
import { useDeepRows } from '../src/workspace2/editors/overrides';
import { RowsProvider, ObjectRows } from '../src/workspace2/rows';
import { useState } from 'react';
import { FormPresentationRow } from '../src/workspace2/FormPresentationRow';
import { compilerIssues, sentenceFor } from '../src/workspace2/checks';
import { nodeDefinition, resolveField, type SchemaField } from '../src/composition-editor';

const nodeVariant = (type: string) => (nodeDefinition().anyOf ?? nodeDefinition().oneOf)!.map(resolveField)
  .find(variant => variant.properties?.type?.const === type)!;

afterEach(cleanup);
const formPath = ['pages', 2, 'components', 0] as const;
function document(): CompositionDocument {
  const value = JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8')).document as CompositionDocument;
  value.pages[2].components = [{
    id: 'entry-editor', title: 'Editor', type: 'form', layout: { span: 1 },
    props: {
      providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [
        { key: 'entry-name', label: 'Name', control: 'text' },
        { key: 'entry-enabled', label: 'Enabled', control: 'toggle' },
      ],
    },
    success: { type: 'back' },
  }];
  return value;
}
type ProviderFormNode = Omit<Extract<CompositionNode, { type: 'form' }>, 'props'> & { props: ProviderFormProps };
function isProviderFormNode(node: CompositionNode): node is ProviderFormNode {
  return node.type === 'form' && !isFlowFormProps(node.props);
}
function form(value: CompositionDocument): ProviderFormNode {
  const node = value.pages[2].components[0];
  if (!isProviderFormNode(node)) throw new Error('Expected provider form');
  return node;
}
function presentation(value = document()) {
  const node = form(value);
  node.props.presentation = {
    initialFocus: 'entry-name',
    sectionHeader: 'Entry',
    sectionFooter: 'Changes use the provider.',
    subtitle: 'Edit one entry.',
    submitOnReturn: true,
  };
  return value;
}
function issues(value: CompositionDocument) {
  try { compileCompositionDocument(value); return []; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues;
  }
}

function FormRows({ value, seen }: { value: CompositionDocument; seen(next: CompositionDocument): void }) {
  const [held, setHeld] = useState(value);
  const onChange = (next: CompositionDocument) => { setHeld(next); seen(next); };
  return <RowsProvider value={{ document: held, onChange, onError: () => {}, problems: new Map() }}>
    <Rows path={[...formPath]}/>
  </RowsProvider>;
}
function Rows({ path }: { path: (string | number)[] }) {
  return <ObjectRows path={path} owner="form" overrides={useDeepRows(path)}/>;
}

describe('form presentation contract', () => {
  it('changes neither an old form nor its manifest when presentation is omitted', () => {
    const value = document();
    expect(issues(value)).toEqual([]);
    expect(compileCompositionDocument(value).capabilities).not.toContain(FORM_PRESENTATION_CAPABILITY);
    expect(compileCompositionDocument(value).expanded.pages[2].components[0]).toEqual(value.pages[2].components[0]);
  });

  it('negotiates the capability and preserves the compiled presentation', () => {
    const value = presentation();
    const compiled = compileCompositionDocument(value);
    expect(compiled.capabilities).toContain(FORM_PRESENTATION_CAPABILITY);
    expect(compiled.expanded.pages[2].components[0]).toEqual(value.pages[2].components[0]);
  });

  it.each([
    ['an empty object', (value: CompositionDocument) => { form(value).props.presentation = {}; }, 'invalid_value', '/document/pages/2/components/0/props/presentation'],
    ['a missing authored focus field', (value: CompositionDocument) => { form(value).props.presentation!.initialFocus = 'missing'; }, 'invalid_combination', '/document/pages/2/components/0/props/presentation/initialFocus'],
    ['a non-text focus field', (value: CompositionDocument) => { form(value).props.presentation!.initialFocus = 'entry-enabled'; }, 'invalid_combination', '/document/pages/2/components/0/props/presentation/initialFocus'],
    ['Return without initial focus', (value: CompositionDocument) => { delete form(value).props.presentation!.initialFocus; }, 'invalid_combination', '/document/pages/2/components/0/props/presentation/submitOnReturn'],
    ['Return on a selection-only form', (value: CompositionDocument) => { form(value).props.selectionOnly = true; }, 'invalid_combination', '/document/pages/2/components/0/props/presentation/submitOnReturn'],
    ['a footer over 500 UTF-8 bytes', (value: CompositionDocument) => { form(value).props.presentation!.sectionFooter = 'é'.repeat(251); }, 'limit_exceeded', '/document/pages/2/components/0/props/presentation/sectionFooter'],
  ] as const)('rejects %s at its semantic pointer', (_name, change, code, pointer) => {
    const value = presentation();
    change(value);
    expect(issues(value)).toContainEqual({ code, pointer });
  });

  it('accepts exactly 500 UTF-8 footer bytes and refuses false as the Return literal', () => {
    const value = presentation();
    form(value).props.presentation!.sectionFooter = 'é'.repeat(250);
    expect(issues(value)).toEqual([]);
    (form(value).props.presentation as unknown as Record<string, unknown>).submitOnReturn = false;
    expect(issues(value)).toContainEqual({
      code: 'unknown_variant', pointer: '/document/pages/2/components/0/props/presentation/submitOnReturn',
    });
  });

  it('does not offer provider presentation for a flow form', () => {
    const value = JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-minimal.json', 'utf8')).document as CompositionDocument;
    const { container } = render(<RowsProvider value={{ document: value, onChange: () => {}, onError: () => {} }}>
      <FormPresentationRow nodePath={[...formPath]} fieldPath={[...formPath, 'props', 'presentation']} label="Presentation"/>
    </RowsProvider>);
    expect(container.childElementCount).toBe(0);
  });

  it('edits a provider form field list as a required list, never as text', () => {
    const props = resolveField(resolveField(nodeVariant('form').properties!.props));
    const fields = resolveField(props.properties!.fields);
    expect(fields.type).toBe('array');
    expect(Object.keys(resolveField(fields.items as SchemaField).properties ?? {})).toEqual(expect.arrayContaining(['key', 'label', 'control']));
    const { container } = render(<FormRows value={document()} seen={() => {}}/>);
    expect(container.querySelector('[data-disclosure="pages/2/components/0/props/fields"]')).not.toBeNull();
    expect([...container.querySelectorAll('input')].map(input => input.value)).not.toContain('[object Object]');
    for (const name of ['Save Label', 'Fields', 'Provider', 'Flow', 'Fallback'])
      expect(screen.queryByRole('button', { name: new RegExp(`^(Remove|Add|Include) ${name}`) })).toBeNull();
    expect(screen.getByRole('button', { name: /Make It a Flow/ })).toBeTruthy();
    cleanup();
    const flowDocument = JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-minimal.json', 'utf8')).document as CompositionDocument;
    const flowRows = render(<FormRows value={flowDocument} seen={() => {}}/>);
    expect(screen.getByRole('button', { name: 'Add Fallback' })).toBeTruthy();
    for (const name of ['providerId', 'saveLabel', 'selectionOnly', 'fields', 'presentation'])
      expect(flowRows.container.querySelector(`[data-field-path="pages/2/components/0/props/${name}"]`)).toBeNull();
  });

  it('authors presentation through the form Inspector without a preview substitute', () => {
    let latest = document();
    render(<FormRows value={latest} seen={next => { latest = next; }}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Add Presentation' }));
    expect(screen.getByText(/provider returns one group/i)).toBeTruthy();
    expect(screen.getByText(/Needs a newer app/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Initial Focus'), { target: { value: 'entry-name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Section Header' }));
    fireEvent.change(screen.getByLabelText('Section Header'), { target: { value: 'Entry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Section Footer' }));
    fireEvent.change(screen.getByLabelText('Section Footer'), { target: { value: 'Changes use the provider.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Subtitle' }));
    fireEvent.change(screen.getByLabelText('Subtitle'), { target: { value: 'Edit one entry.' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Save on Return' }));

    expect(form(latest).props.presentation).toEqual({
      initialFocus: 'entry-name',
      sectionHeader: 'Entry',
      sectionFooter: 'Changes use the provider.',
      subtitle: 'Edit one entry.',
      submitOnReturn: true,
    });
    expect(compilerIssues(latest)).toEqual([]);
    expect(screen.getByText(/at most 500 UTF-8 bytes/i)).toBeTruthy();
  });

  it('opens Presentation without changing the document and removes a saved presentation', () => {
    const original = document();
    let latest = original;
    render(<FormRows value={original} seen={next => { latest = next; }}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Add Presentation' }));
    expect(latest).toBe(original);
    fireEvent.click(screen.getByRole('button', { name: 'Add Subtitle' }));
    fireEvent.change(screen.getByLabelText('Subtitle'), { target: { value: 'Details' } });
    expect(compileCompositionDocument(latest).capabilities).toContain(FORM_PRESENTATION_CAPABILITY);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Presentation' }));
    expect(latest).toEqual(original);
    expect(compileCompositionDocument(latest).capabilities).toEqual(compileCompositionDocument(original).capabilities);
  });

  it('clears focus and its Return dependency, then omits the presentation when its last setting is removed', () => {
    const value = document();
    form(value).props.presentation = { initialFocus: 'entry-name', submitOnReturn: true, subtitle: 'Details' };
    let latest = value;
    render(<FormRows value={value} seen={next => { latest = next; }}/>);
    fireEvent.change(screen.getByLabelText('Initial Focus'), { target: { value: '' } });
    expect(form(latest).props.presentation).toEqual({ subtitle: 'Details' });
    expect(compilerIssues(latest)).toEqual([]);
    expect((screen.getByRole('switch', { name: 'Save on Return' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Subtitle' }));
    expect(latest).toEqual(document());
    expect(compileCompositionDocument(latest).capabilities).not.toContain(FORM_PRESENTATION_CAPABILITY);
  });

  it('uses precise Studio words for both semantic refusal paths', () => {
    const value = presentation();
    form(value).props.presentation!.initialFocus = 'entry-enabled';
    expect(sentenceFor(value, issues(value).find(issue => issue.pointer.endsWith('/initialFocus'))!).sentence)
      .toContain('text field authored on this form');
    form(value).props.presentation!.initialFocus = 'entry-name';
    form(value).props.selectionOnly = true;
    expect(sentenceFor(value, issues(value).find(issue => issue.pointer.endsWith('/submitOnReturn'))!).sentence)
      .toContain('normal saving');
  });
});
