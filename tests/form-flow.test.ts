import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  BARCODE_SCANNER_CAPABILITY, FORM_FLOW_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
  formFlowCapabilities, formFlowSampleKey, lowerFormFlows, type FormFlow,
} from '../src/shared/composition/form-flow';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { CompositionNode, FormProps, ProviderFormProps } from '../src/shared/composition/schema';
import type { Json } from '../src/shared/types';
import { checkOperand, checkPredicate, type FormFlowOperand, type FormFlowPredicate } from '../src/shared/composition/expression';
import { compositionWarnings } from '../src/shared/composition/lints';
import { formFlowSpecFirstIssues } from '../scripts/form-flow-corpus-expectations';
import { servedDocument, shippedCompositionCapabilities } from '../src/shared/composition/publish-target';

const minimal = () => JSON.parse(readFileSync('contract/corpus/accept/form-flow-minimal.json', 'utf8'));
const addItem = () => JSON.parse(readFileSync('contract/corpus/accept/form-flow-add-item.json', 'utf8'));
const form = (envelope: ReturnType<typeof minimal>) => envelope.document.pages[2].components[0];
const compile = (document: unknown) => compileCompositionDocument(document);
const targetWithoutFormFlow = shippedCompositionCapabilities.filter(id => id !== FORM_FLOW_CAPABILITY);
const firstIssue = (document: unknown) => {
  try { compile(document); return undefined; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues[0];
  }
};

describe('form-flow contract', () => {
  it('exports an exclusive form-props union that remains JSON-compatible', () => {
    const flow: FormFlow = minimal().document.pages[2].components[0].props.flow;
    const provider: ProviderFormProps = {
      providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }],
    };
    const flowOnly: FormProps = { flow };
    const withFallback: FormProps = { flow, fallback: provider };
    const node: Extract<CompositionNode, { type: 'form' }> = {
      id: 'flow-form', title: 'Flow', type: 'form', layout: { span: 1 }, props: flowOnly,
    };
    const json: Json = node;
    // @ts-expect-error provider and flow properties cannot be authored together
    const invalid: FormProps = { ...provider, flow };
    expect(withFallback.fallback).toEqual(provider);
    expect(json).toBe(node);
    void invalid;
  });

  it('compiles a shipped flow and lists all of its capabilities on the target', () => {
    const envelope = minimal();
    expect(compile(envelope.document).capabilities).toEqual(expect.arrayContaining([
      FORM_FLOW_CAPABILITY, 'sh.form@1', 'sh.operands@1',
    ]));
    expect(shippedCompositionCapabilities).toEqual(expect.arrayContaining([
      BARCODE_SCANNER_CAPABILITY, FORM_FLOW_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
    ]));
  });

  it('requires scanner and capture capabilities only when their controls exist', () => {
    const envelope = addItem();
    delete form(envelope).props.flow.submit.refresh;
    expect(formFlowCapabilities(form(envelope).props.flow)).toEqual([
      BARCODE_SCANNER_CAPABILITY, 'sh.conditions@1', 'sh.enabled-when@1', FORM_FLOW_CAPABILITY,
      PHOTO_CAPTURE_CAPABILITY, 'sh.visible-when@1',
    ]);
    expect(compile(envelope.document).capabilities).toEqual(expect.arrayContaining([
      BARCODE_SCANNER_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
    ]));
  });

  it('keeps new expression forms out of non-flow slots', () => {
    const draft = minimal();
    draft.document.pages[1].components[0].props.value = {
      type: 'expr', value: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' },
    };
    expect(firstIssue(draft.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/1/components/0/props/value/value/from',
    });
    draft.document.pages[1].components[0].props.value = { type: 'expr', value: { type: 'step', part: 'number' } };
    expect(firstIssue(draft.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/1/components/0/props/value/value',
    });
  });

  it('lowers an unsupported flow to its authored provider fallback without changing the draft', () => {
    const envelope = minimal();
    const fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }] };
    form(envelope).props.fallback = fallback;
    const original = structuredClone(envelope.document);
    const lowered = servedDocument(envelope.document, targetWithoutFormFlow);
    expect(lowered.unlowered).toEqual([]);
    expect(form({ document: lowered.document }).props).toEqual(fallback);
    expect(envelope.document).toEqual(original);
    expect(compile(lowered.document).capabilities).not.toContain(FORM_FLOW_CAPABILITY);
  });

  it('refuses lowering a flow without fallback and strips one from a supporting target', () => {
    const envelope = minimal();
    const fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }] };
    expect(servedDocument(envelope.document, targetWithoutFormFlow).unlowered).toEqual([
      '/document/pages/2/components/0/props/flow',
    ]);
    form(envelope).props.fallback = fallback;
    const lowered = servedDocument(envelope.document, shippedCompositionCapabilities);
    expect(lowered.unlowered).toEqual([]);
    expect(form({ document: lowered.document }).props).not.toHaveProperty('fallback');
    expect(form({ document: lowered.document }).props.flow).toBeDefined();
  });

  it.each([
    ['missing', undefined, 'missing_required'], ['null', null, 'unknown_variant'], ['boolean', true, 'unknown_variant'],
    ['number', 42, 'unknown_variant'], ['object', {}, 'unknown_variant'], ['array', [], 'unknown_variant'],
    ['unknown string', 'future-control', 'unknown_variant'],
  ])('preserves the provider control diagnostic for %s values', (_label, control, code) => {
    const envelope = minimal();
    const field = { key: 'title', label: 'Title', ...(control === undefined ? {} : { control }) };
    form(envelope).props = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false, fields: [field] };
    expect(firstIssue(envelope.document)).toEqual({
      code, pointer: '/document/pages/2/components/0/props/fields/0/control',
    });
  });

  it('preserves base diagnostics for malformed non-flow provider fields', () => {
    const root = '/document/pages/2/components/0/props';
    const variants = (missing: string, wrong: string, object: string | undefined = wrong, unknown = undefined) => [
      ['absent', undefined, missing], ['null', null, wrong], ['number', 42, wrong], ['boolean', true, wrong],
      ['array', [], object], ['object', {}, object], ['unknown string', 'future-value', unknown],
    ] as const;
    const expected = [
      { path: ['providerId'], pointer: `${root}/providerId`, cases: variants('missing_required', 'invalid_value', 'invalid_value', undefined) },
      { path: ['saveLabel'], pointer: `${root}/saveLabel`, cases: variants('missing_required', 'invalid_value', 'invalid_value', undefined) },
      { path: ['selectionOnly'], pointer: `${root}/selectionOnly`, cases: [
        ['absent', undefined, 'missing_required'], ['null', null, 'invalid_value'], ['number', 42, 'invalid_value'],
        ['boolean', true, undefined], ['array', [], 'invalid_value'], ['object', {}, 'invalid_value'],
        ['unknown string', 'future-value', 'invalid_value'],
      ] as const },
      { path: ['fields'], pointer: `${root}/fields`, cases: [
        ['absent', undefined, 'missing_required'], ['null', null, 'invalid_value'], ['number', 42, 'invalid_value'],
        ['boolean', true, 'invalid_value'], ['array', [], 'limit_exceeded'], ['object', {}, 'invalid_value'],
        ['unknown string', 'future-value', 'invalid_value'],
      ] as const },
      { path: ['fields', 0, 'key'], pointer: `${root}/fields/0/key`, cases: variants('missing_required', 'invalid_value') },
      { path: ['fields', 0, 'label'], pointer: `${root}/fields/0/label`, cases: variants('missing_required', 'invalid_value') },
      { path: ['fields', 0, 'control'], pointer: `${root}/fields/0/control`, cases: [
        ['absent', undefined, 'missing_required'], ['null', null, 'unknown_variant'], ['number', 42, 'unknown_variant'],
        ['boolean', true, 'unknown_variant'], ['array', [], 'unknown_variant'], ['object', {}, 'unknown_variant'],
        ['unknown string', 'future-value', 'unknown_variant'],
      ] as const },
    ] as const;
    const set = (props: object, path: readonly (string | number)[], value: unknown) => {
      let owner = props;
      for (const part of path.slice(0, -1)) {
        const child = Reflect.get(owner, part);
        if (child === null || typeof child !== 'object') throw new Error(`Expected object at ${path.join('.')}.`);
        owner = child;
      }
      const key = path.at(-1)!;
      if (value === undefined) Reflect.deleteProperty(owner, key); else Reflect.set(owner, key, value);
    };
    for (const target of expected) for (const [variant, value, code] of target.cases) {
      const envelope = minimal();
      const props = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
        fields: [{ key: 'title', label: 'Title', control: 'text' }] };
      set(props, target.path, value);
      form(envelope).props = props;
      expect(firstIssue(envelope.document), `${target.path.join('.')} ${variant}`).toEqual(code === undefined ? undefined : { code, pointer: target.pointer });
    }

    const entries = [
      ['null', null, 'invalid_value'], ['number', 42, 'invalid_value'], ['boolean', true, 'invalid_value'],
      ['array', [], 'invalid_value'], ['object', {}, 'missing_required'], ['unknown string', 'future-value', 'invalid_value'],
    ] as const;
    for (const [variant, entry, code] of entries) {
      const envelope = minimal();
      form(envelope).props = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false, fields: [entry] };
      expect(firstIssue(envelope.document), `fields.0 ${variant}`).toEqual({
        code, pointer: variant === 'object' ? `${root}/fields/0/control` : `${root}/fields/0`,
      });
    }
  });

  it('pins the spec first-issue table against the committed corpus metadata', () => {
    const index: { cases: { file: string; issue?: { code: string; pointer: string }; studioIssue?: { code: string; pointer: string } }[] } =
      JSON.parse(readFileSync('contract/corpus/index.json', 'utf8'));
    const cases = new Map(index.cases.map(entry => [entry.file, entry]));
    expect(Object.keys(formFlowSpecFirstIssues)).toHaveLength(61);
    for (const [name, expected] of Object.entries(formFlowSpecFirstIssues)) {
      const entry = cases.get(`reject/${name}.json`);
      expect(entry, name).toBeDefined();
      expect(entry?.studioIssue ?? entry?.issue, name).toEqual(expected);
    }
  });

  it('types direct and nested flow expressions without casts', () => {
    const draftRead: FormFlowOperand = {
      type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable',
    };
    const directFailureText: NonNullable<FormFlow['operations']>[number]['failureText'] = draftRead;
    const nestedFormat: FormFlowOperand = {
      type: 'format', pattern: 'Unable to save {title}.', args: { title: draftRead },
    };
    expect(directFailureText).toBe(draftRead);
    expect(nestedFormat).toEqual(expect.objectContaining({ type: 'format' }));
  });

  it('resolves refresh providers and pipeline sources in separate namespaces', () => {
    const envelope = minimal();
    envelope.document.pages[0].components.push({
      id: 'inventory', title: 'Inventory', type: 'collection', layout: { span: 1 },
      props: { providerId: 'records-inventory-pantry', template: 'inventory', loadingText: 'Loading', emptyText: 'Empty' },
    });
    form(envelope).props.flow.submit.refresh = [{ providerId: 'records-inventory-pantry' }];
    expect(firstIssue(envelope.document)).toBeUndefined();

    form(envelope).props.flow.submit.refresh = [{ providerId: 'source-power' }];
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_reference', pointer: '/document/pages/2/components/0/props/flow/submit/refresh/0/providerId',
    });

    for (const sourceId of ['source-entity', 'source-power']) {
      form(envelope).props.flow.submit.refresh = [{ sourceId }];
      expect(firstIssue(envelope.document)).toEqual({
        code: 'invalid_reference', pointer: '/document/pages/2/components/0/props/flow/submit/refresh/0/sourceId',
      });
    }

    envelope.document.dataSources.push({ id: 'source-refresh', kind: 'model', model: 'pipeline@1', inputs: {
      title: 'Refresh fixture', parameters: [], request: { type: 'service-response', domain: 'script', service: 'form_flow_refresh', timeoutSeconds: 5, responseShape: { kind: 'string' } },
      steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' }, refresh: { on: ['manual'], staleAfterSeconds: 60 },
    } });
    form(envelope).props.flow.submit.refresh = [{ sourceId: 'source-refresh' }];
    expect(firstIssue(envelope.document)).toBeUndefined();
  });

  it('checks every initial predicate edge for flow-scope references', () => {
    const initial = form(minimal()).props.flow.draft[0].initial;
    expect(initial).toBeUndefined();
    const prefix = '/document/pages/2/components/0/props/flow/draft/0/initial/cases/0/when';
    const cases = [
      [{ type: 'exists', value: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' } }, `${prefix}/value`],
      [{ type: 'exists', value: { type: 'read', from: { type: 'result', operation: 'save', path: ['name'] }, as: 'string', missing: 'unavailable' } }, `${prefix}/value`],
      [{ type: 'touched', key: 'title' }, prefix],
      [{ type: 'operation', id: 'save', is: ['running'] }, prefix],
    ] as const;
    cases.forEach(([when, pointer]) => {
      const envelope = minimal();
      form(envelope).props.flow.draft[0].initial = {
        type: 'choose', cases: [{ when, then: { type: 'literal', value: 'yes' } }], otherwise: { type: 'literal', value: 'no' },
      };
      expect(firstIssue(envelope.document)).toEqual({ code: 'invalid_combination', pointer });
    });
  });

  it.each([
    ['draft', { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' }],
    ['result', { type: 'read', from: { type: 'result', operation: 'save', path: ['name'] }, as: 'string', missing: 'unavailable' }],
    ['source', { type: 'read', from: { type: 'source', sourceId: 'source-entity', path: ['state'] }, as: 'string', missing: 'unavailable' }],
  ])('counts exactly 128 real AST nodes with %s reads and rejects 129', (_name, read) => {
    const envelope = minimal();
    const operation = form(envelope).props.flow.operations[0];
    const fixture = (extra: boolean) => Array.from({ length: 32 }, (_, index) => ({
      key: `entry${index}`, value: { type: 'object', fields: {
        read, first: { type: 'literal', value: index }, second: { type: 'literal', value: String(index) },
        ...(extra && index === 0 ? { third: { type: 'literal', value: true } } : {}),
      } },
    }));
    operation.data = fixture(false);
    expect(firstIssue(envelope.document)).toBeUndefined();
    operation.data = fixture(true);
    expect(firstIssue(envelope.document)).toEqual({
      code: 'limit_exceeded', pointer: '/document/pages/2/components/0/props/flow/operations/0',
    });
  });

  it('does not count tagged literal payload records as expression nodes', () => {
    for (const tag of ['type', 'kind']) {
      const envelope = minimal();
      form(envelope).props.flow.operations[0].data = Array.from({ length: 8 }, (_, index) => ({
        key: `record${index}`, value: { type: 'literal', value: Array.from({ length: 20 }, (_value, offset) => ({
          [tag]: 'record', offset,
        })) },
      }));
      expect(firstIssue(envelope.document)).toBeUndefined();
    }
  });

  it('checks nested initial predicate scopes through choose and exists operands', () => {
    const envelope = minimal();
    form(envelope).props.flow.draft[0].initial = {
      type: 'choose', cases: [{
        when: { type: 'exists', value: {
          type: 'choose', cases: [{ when: { type: 'touched', key: 'title' }, then: { type: 'literal', value: 'yes' } }],
          otherwise: { type: 'literal', value: 'no' },
        } }, then: { type: 'literal', value: 'yes' },
      }], otherwise: { type: 'literal', value: 'no' },
    };
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_combination',
      pointer: '/document/pages/2/components/0/props/flow/draft/0/initial/cases/0/when/value/cases/0/when',
    });
  });

  it.each([false, true])('enforces then depth independent of operation array order (reversed=%s)', reversed => {
    const envelope = minimal();
    const ids = Array.from({ length: 6 }, (_, index) => `op${index}`);
    const operations = ids.map((id, index) => ({
      id, kind: 'fire', service: ['script', `form_flow_${id}`].join('.'), data: [], timeoutSeconds: 5, mode: 'blocking',
      failureText: { type: 'literal', value: 'Failed' }, ...(index < ids.length - 1 ? { then: [ids[index + 1]] } : {}),
    }));
    const flowValue = form(envelope).props.flow;
    flowValue.operations = reversed ? [...operations].reverse() : operations;
    flowValue.submit.operation = 'op0';
    expect(firstIssue(envelope.document)).toEqual({
      code: 'limit_exceeded', pointer: `/document/pages/2/components/0/props/flow/operations/${reversed ? 1 : 4}/then/0`,
    });
  });

  it('reads the capture input in a capture operation data guard and nowhere else', () => {
    const input = { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' };
    const guard = { type: 'not', of: { type: 'compare', op: 'eq', left: input, right: { type: 'literal', value: '' } } };
    const captured = addItem();
    form(captured).props.flow.operations[3].data[0].when = guard;
    expect(compile(captured.document).document.pages[2].components[0]).toEqual(form(captured));
    const elsewhere = addItem();
    form(elsewhere).props.flow.operations[0].data[0].when = guard;
    expect(firstIssue(elsewhere.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/flow/operations/0/data/0/when/of/left/from',
    });
  });

  it('counts a capture input read only in a data guard as carrying the input', () => {
    const input = { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' };
    const envelope = addItem();
    form(envelope).props.flow.operations[3].data[0] = {
      key: 'image', when: { type: 'exists', value: input }, value: { type: 'literal', value: 'captured' },
    };
    expect(firstIssue(envelope.document)).toBeUndefined();
    form(envelope).props.flow.operations[3].data[0].when = { type: 'exists', value: { type: 'literal', value: 'x' } };
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_value', pointer: expect.stringMatching(/\/capture\/onCapture$/),
    });
  });

  it('keeps Data Flow condition budgets out of form-flow predicates', () => {
    const leaf: FormFlowPredicate = { type: 'exists', value: { type: 'literal', value: 'x' } };
    let deep: FormFlowPredicate = leaf;
    for (let level = 0; level < 6; level++) deep = { type: 'not', of: deep };
    const wide: FormFlowPredicate = { type: 'any', of: Array.from({ length: 11 }, (): FormFlowPredicate => ({ type: 'not', of: { type: 'not', of: leaf } })) };
    for (const observer of [undefined, () => {}]) for (const predicate of [deep, wide]) {
      expect(checkPredicate(predicate, '', false, undefined, observer).issues).toEqual([]);
      expect(checkPredicate(predicate, '', 'form', undefined, observer).issues).toEqual([]);
      expect(checkPredicate(predicate, '', true, undefined, observer).issues).toContainEqual(expect.objectContaining({ code: 'limit_exceeded' }));
    }
    const envelope = minimal();
    form(envelope).props.flow.steps[0].primary.enabledWhen = deep;
    expect(firstIssue(envelope.document)).toBeUndefined();
  });

  it('lets a form flow read document sources that a Data Flow refuses', () => {
    const source = 'source-entity', options = { type: 'source' as const, sourceId: source, path: ['attributes', 'options'] };
    const reads: FormFlowOperand[] = [{ type: 'raw-state', sourceId: source }, { type: 'last-changed', sourceId: source },
      { type: 'list-count', from: options }, { type: 'list-includes', from: options, value: { type: 'literal', value: 'a' } },
      { type: 'count', of: [{ test: { type: 'exists', value: { type: 'raw-state', sourceId: source } } }] }];
    const envelope = minimal(), flowValue = form(envelope).props.flow;
    flowValue.subtitle = reads[0];
    flowValue.steps[0].instructions = reads.slice(1, 3);
    flowValue.steps[0].primary.enabledWhen = { type: 'all', of: reads.slice(3).map(value => ({ type: 'exists', value })) };
    expect(compile(envelope.document).capabilities).toEqual(expect.arrayContaining(
      ['sh.count@1', 'sh.entity-time@1', 'sh.list-read@1', 'sh.raw-state@1']));
    for (const observer of [undefined, () => {}]) for (const value of reads) {
      const exists: FormFlowPredicate = { type: 'exists', value };
      expect(checkOperand(value, '', false, 'form', undefined, observer).issues).toEqual([]);
      expect(checkPredicate(exists, '', 'form', undefined, observer).issues).toEqual([]);
      expect(checkOperand(value, '', false, true, undefined, observer).issues).toContainEqual({ code: 'invalid_combination', pointer: '' });
      expect(checkPredicate(exists, '', true, undefined, observer).issues).toContainEqual({ code: 'invalid_combination', pointer: '/value' });
    }
    flowValue.subtitle = { type: 'clock', part: 'now-second' };
    expect(firstIssue(envelope.document)).toEqual({ code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/flow/subtitle' });
  });

  it('rejects an empty assign list on a fire operation', () => {
    const envelope = minimal();
    form(envelope).props.flow.operations[0].assign = [];
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/flow/operations/0/assign',
    });
  });

  it('reports the full base issue list for paired non-flow provider malformations', () => {
    const parity = JSON.parse(readFileSync('tests/fixtures/form-provider-diagnostic-parity.json', 'utf8'));
    const envelope = JSON.parse(readFileSync(parity.source, 'utf8'));
    const issues = (document: unknown) => {
      try { compile(document); return []; }
      catch (error) {
        if (!(error instanceof CompositionValidationError)) throw error;
        return error.issues;
      }
    };
    expect(parity.cases.length).toBeGreaterThan(20);
    for (const entry of parity.cases) {
      const document = structuredClone(envelope.document);
      let owner = document;
      for (const part of String(parity.form).split('/').slice(1)) owner = owner[part];
      owner.props = entry.props;
      expect(issues(document), entry.name).toEqual(entry.issues);
    }
  });

  it.each(['__proto__', '0', 'bad.path'])('rejects an unsafe pick result path segment %s', segment => {
    const envelope = minimal();
    form(envelope).props.flow.operations[0].data = [{ pick: ['title'], from: { operation: 'save', path: [segment] } }];
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_value', pointer: '/document/pages/2/components/0/props/flow/operations/0/data/0/from/path/0',
    });
  });

  it('includes picked service-data keys in idempotency collisions', () => {
    const envelope = minimal();
    const operation = form(envelope).props.flow.operations[0];
    operation.idempotencyKey = 'title';
    operation.data = [{ pick: ['title'], from: { operation: 'save', path: ['product'] } }];
    expect(firstIssue(envelope.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/flow/operations/0/idempotencyKey',
    });
  });

  it('keeps field identities unique across every group in a step', () => {
    const envelope = minimal();
    const step = form(envelope).props.flow.steps[0];
    step.groups = [
      { id: 'first', fields: [step.groups[0].fields[0]] },
      { id: 'second', fields: [structuredClone(step.groups[0].fields[0])] },
    ];
    expect(firstIssue(envelope.document)).toEqual({
      code: 'duplicate_id', pointer: '/document/pages/2/components/0/props/flow/steps/0/groups/1/fields/0/id',
    });
  });

  it('enforces the draft-key grammar on declarations and references', () => {
    const mutations = [
      (envelope: any) => { form(envelope).props.flow.draft[0].key = '1bad.key'; },
      (envelope: any) => { form(envelope).props.flow.steps[0].groups[0].fields[0].key = 'bad-key'; },
      (envelope: any) => { form(envelope).props.flow.operations[0].data[0].value.from.key = 'a'.repeat(41); },
      (envelope: any) => { form(envelope).props.flow.steps[0].groups[0].visibleWhen = { type: 'touched', key: 'bad.key' }; },
    ];
    mutations.forEach(mutate => {
      const envelope = minimal();
      mutate(envelope);
      expect(firstIssue(envelope.document)?.code).toBe('invalid_value');
    });
    const envelope = minimal();
    form(envelope).props.flow.draft[0].key = 'A' + 'b'.repeat(39);
    form(envelope).props.flow.steps[0].groups[0].fields[0].key = 'A' + 'b'.repeat(39);
    form(envelope).props.flow.operations[0].data[0].value.from.key = 'A' + 'b'.repeat(39);
    expect(firstIssue(envelope.document)).toBeUndefined();
  });

  it('checks secondary step actions and their enablement', () => {
    const envelope = minimal();
    form(envelope).props.flow.steps[0].secondary = {
      label: { type: 'literal', value: 'Cancel' },
      enabledWhen: { type: 'operation', id: 'save', is: ['idle'] },
      do: [{ type: 'back' }, { type: 'submit' }],
    };
    expect(firstIssue(envelope.document)).toBeUndefined();
  });

  it('checks navigation and submit actions from buttons in the flow graph', () => {
    const lastStep = minimal();
    form(lastStep).props.flow.steps[0].groups[0].fields.push({
      id: 'advance', label: 'Advance', control: 'button', do: [{ type: 'next' }],
    });
    const buttonIndex = form(lastStep).props.flow.steps[0].groups[0].fields.length - 1;
    expect(firstIssue(lastStep.document)).toEqual({
      code: 'invalid_reference', pointer: `/document/pages/2/components/0/props/flow/steps/0/groups/0/fields/${buttonIndex}/do/0`,
    });

    const reachable = minimal();
    const flowValue = form(reachable).props.flow;
    flowValue.steps.push(structuredClone(flowValue.steps[0]));
    flowValue.steps[1].id = 'review';
    flowValue.steps[0].groups[0].fields.push({
      id: 'review', label: 'Review', control: 'button', do: [{ type: 'goto', step: 'review' }],
    });
    flowValue.steps[1].primary.do = [{ type: 'goto', step: 'details' }];
    flowValue.steps[1].groups[0].fields.push({
      id: 'save', label: 'Save', control: 'button', do: [{ type: 'submit' }],
    });
    expect(firstIssue(reachable.document)).toBeUndefined();
  });

  it.each([undefined, { whileBusy: 'cancel' }])('requires exit copy for confirming per-operation policy %#', exit => {
    const envelope = minimal();
    const flowValue = form(envelope).props.flow;
    if (exit !== undefined) flowValue.exit = exit;
    flowValue.operations[0].exitWhileBusy = 'confirm';
    expect(firstIssue(envelope.document)).toEqual({
      code: 'missing_required', pointer: '/document/pages/2/components/0/props/flow/exit/confirm',
    });
  });

  it('requires the exact predicate and presentation-slot capability closure', () => {
    const flowIds = new Set(['sh.form-flow@1', 'sh.conditions@1', 'sh.visible-when@1', 'sh.enabled-when@1',
      'sh.barcode-scanner@1', 'sh.photo-capture@1']);
    const envelope = JSON.parse(readFileSync('contract/corpus/accept/form-flow-predicates.json', 'utf8'));
    expect(compile(envelope.document).capabilities.filter((capability: string) => flowIds.has(capability))).toEqual([
      'sh.conditions@1', 'sh.enabled-when@1', 'sh.form-flow@1', 'sh.visible-when@1',
    ]);
    const reference = addItem();
    expect(formFlowCapabilities(form(reference).props.flow).sort()).toEqual([
      'sh.barcode-scanner@1', 'sh.conditions@1', 'sh.enabled-when@1', 'sh.form-flow@1',
      'sh.photo-capture@1', 'sh.visible-when@1',
    ]);
  });

  it('lowers only real flow nodes through nested UI child lists and saved components', () => {
    const flowNode = () => {
      const envelope = minimal();
      const node = form(envelope);
      node.props.fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
        fields: [{ key: 'title', label: 'Title', control: 'text' }] };
      return node;
    };
    const document = { pages: [{ components: [
      { type: 'local-tabs', tabs: [{ children: [flowNode()] }], blocks: [{ children: [flowNode()] }] },
      { type: 'section', children: [flowNode()] },
    ] }], modals: [], levels: [{ components: [flowNode()] }], componentLibrary: [{ node: flowNode() }] };
    const result = lowerFormFlows(document, targetWithoutFormFlow);
    const fallback = flowNode().props.fallback;
    const localTabs = result.document.pages[0].components[0], section = result.document.pages[0].components[1];
    if (localTabs.type !== 'local-tabs' || localTabs.blocks === undefined || section.type !== 'section' || section.children === undefined)
      throw new Error('Expected the authored child-list fixtures.');
    expect(localTabs.tabs[0].children[0].props).toEqual(fallback);
    expect(localTabs.blocks[0].children[0].props).toEqual(fallback);
    expect(section.children[0].props).toEqual(fallback);
    expect(result.document.levels[0].components[0].props).toEqual(fallback);
    expect(result.document.componentLibrary[0].node.props).toEqual(fallback);
    expect(result.unlowered).toEqual([]);
    const supported = lowerFormFlows(document, shippedCompositionCapabilities);
    const supportedSection = supported.document.pages[0].components[1];
    if (supportedSection.type !== 'section' || supportedSection.children === undefined) throw new Error('Expected the section fixture.');
    expect(supportedSection.children[0].props).not.toHaveProperty('fallback');
    expect(lowerFormFlows(null, targetWithoutFormFlow)).toEqual({ document: null, unlowered: [] });
  });

  it('never lowers a form-shaped literal in non-flow service data', () => {
    const envelope = minimal();
    const fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }] };
    form(envelope).props.fallback = fallback;
    const literalForm = { type: 'form', props: { flow: { draft: [] }, fallback: { providerId: 'literal-provider' } } };
    const button = { id: 'literal-payload', title: 'Run', type: 'primary-button', layout: { span: 1 }, props: {},
      action: { type: 'call-service', domain: 'script', service: 'fixture', data: { type: 'object', fields: {
        payload: { type: 'literal', value: literalForm },
      } } } };
    envelope.document.pages[0].components.push(button);
    const served = servedDocument(envelope.document, targetWithoutFormFlow).document;
    expect(served.pages[0].components.at(-1).action.data.fields.payload.value).toEqual(literalForm);
    expect(served.pages[2].components[0].props).toEqual(fallback);
  });

  it('exposes stable sample keys and the four non-blocking authoring warnings', () => {
    const envelope = minimal();
    form(envelope).props.flow.title = 'Ignored flow title';
    form(envelope).props.flow.operations[0].service = 'missing.service';
    envelope.document.modals[0].components.push(structuredClone(form(envelope)));
    const warnings = compositionWarnings(envelope.document, { serviceNames: new Set() });
    expect(warnings.map(warning => warning.code)).toEqual(expect.arrayContaining([
      'form_flow_submit_without_idempotency', 'form_flow_service_unknown', 'form_flow_mutating_preview', 'form_flow_title_ignored',
    ]));
    expect(formFlowSampleKey('scan-item', 'resolve')).toBe('form-flow:scan-item:resolve');
  });
});
