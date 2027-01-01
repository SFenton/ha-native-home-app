import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { parameterProblems } from '../src/shared/composition/present-action';
import { activeArguments, initialNav, reduceNavigation } from '../src/preview2/navigation';
import { CompositionValidationError } from '../src/shared/composition/json';
import { resolveRequest, type PipelineInputs } from '../src/shared/composition/pipeline';

const base = JSON.parse(readFileSync(path.resolve(__dirname, '../contract/corpus/accept/fixture-composition-first-slice.json'), 'utf8')).document as CompositionDocument;
const document = (): CompositionDocument => {
  const doc = structuredClone(base);
  doc.modals[0].parameters = { recordId: { type: 'string', optional: true } };
  doc.modals.push({ ...structuredClone(doc.modals[0]), id: 'modal-second', components: [], parameters: { recordId: { type: 'string', default: 'default' } } });
  return doc;
};
const action = (modalId: string, recordId: string, ifPresented: 'reject' | 'replace' = 'replace') => ({ type: 'present' as const, modalId, arguments: { recordId: { type: 'literal' as const, value: recordId } }, ifPresented, frozen: { recordId } });
const textRead = (sourceId: string, path = ['state']): CompositionNode => ({
  id: 'node-scoped', type: 'text', title: 'Scoped', layout: { span: 1 },
  props: { value: { type: 'read', from: { type: 'source', sourceId, path }, as: 'string', missing: 'unavailable' }, style: 'body', unavailableText: 'Unavailable' },
});
const scopedDocument = (): CompositionDocument => {
  const doc = document();
  doc.dataSources.push({ id: 'source-scoped', kind: 'ha-entity', entityId: { type: 'present-arg', name: 'recordId', path: [] } });
  doc.dataSources.push({ id: 'source-dependent', kind: 'model', model: 'pipeline@1', inputs: {
    title: 'Dependent', parameters: [{ name: 'state', type: 'string', value: { type: 'read', from: { type: 'source', sourceId: 'source-scoped', path: ['state'] }, as: 'string', missing: 'unavailable' } }],
    request: { type: 'none', value: { type: 'param', name: 'state' } }, steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' },
  } });
  doc.modals[0].components = [textRead('source-dependent', ['value'])];
  return doc;
};
const issues = (doc: CompositionDocument) => {
  try { compileCompositionDocument(doc); return []; }
  catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; }
};

describe('W04 record passing', () => {
  it('enforces independent parameter rules', () => {
    expect(parameterProblems({ value: { type: 'string', optional: true, default: 'x', shape: { kind: 'string' } } }, '/parameters')).toEqual([
      { code: 'invalid_combination', pointer: '/parameters/value' }, { code: 'invalid_combination', pointer: '/parameters/value' },
    ]);
    expect(parameterProblems({ value: { type: 'record' } }, '/parameters')).toEqual([{ code: 'invalid_combination', pointer: '/parameters/value' }]);
  });
  it('does not stack sheets and preserves same-argument sessions', () => {
    const doc = document(), id = doc.modals[0].id, state = initialNav(doc);
    const first = reduceNavigation(doc, state, action(id, 'a'));
    expect(first.sheets).toHaveLength(1);
    expect(reduceNavigation(doc, first, action(id, 'a'))).toBe(first);
    const pushed = { ...first, sheets: [{ ...first.sheets[0], pages: ['pushed'] }] };
    const popped = reduceNavigation(doc, pushed, action(id, 'a'));
    expect(popped.sheets[0]).toMatchObject({ id: first.sheets[0].id, pages: [], arguments: { recordId: 'a' } });
    const changed = reduceNavigation(doc, first, action(id, 'b'));
    expect(changed.sheets[0].id).not.toBe(first.sheets[0].id);
    expect(reduceNavigation(doc, first, action(doc.modals[1].id, 'b', 'reject'))).toBe(first);
    expect(reduceNavigation(doc, first, action(doc.modals[1].id, 'b')).sheets).toHaveLength(1);
  });
  it('compiles declared parameter shapes without using the legacy stub', () => {
    const doc = document();
    expect(compileCompositionDocument(doc).capabilities).toContain('sh.route-arguments@1');
  });
  it('checks computed present arguments directionally and permits extra object fields', () => {
    const doc = document(), modal = doc.modals[0];
    modal.parameters = { record: { type: 'record', optional: true, shape: { kind: 'object', fields: { id: { shape: { kind: 'string' } }, label: { shape: { kind: 'string' } } } } } };
    const action = (fields: string[]) => ({ id: 'shape-action', title: 'Shape', type: 'primary-button', layout: { span: 1 }, props: {}, action: { type: 'present', modalId: modal.id, ifPresented: 'replace', arguments: { record: { type: 'object', fields: Object.fromEntries(fields.map(name => [name, { type: 'literal', value: name }])) } } } }) as CompositionNode;
    doc.pages[2].components = [action(['id'])];
    expect(issues(doc)).toContainEqual({ code: 'binding_type', pointer: '/document/pages/2/components/0/action/arguments/record' });
    doc.pages[2].components = [action(['id', 'label', 'extra'])];
    expect(issues(doc)).toEqual([]);
  });
  it('rejects undeclared arguments and required push targets with their own pointers', () => {
    const doc = document();
    const modal = doc.modals[0], target = doc.modals[1];
    target.parameters = { recordId: { type: 'string' } };
    modal.components = [{ id: 'route-push', title: 'Push', type: 'primary-button', layout: { span: 1 }, props: {}, action: { type: 'push', pageId: target.id, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } }];
    const compile = () => { try { compileCompositionDocument(doc); } catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; } return []; };
    expect(compile()).toContainEqual({ code: 'missing_required', pointer: '/document/modals/0/components/0/action/arguments/recordId' });
    modal.components = [];
    modal.presentation.subtitle = { type: 'expr', value: { type: 'present-arg', name: 'unknown' } };
    expect(compile()).toContainEqual({ code: 'invalid_reference', pointer: '/document/modals/0/presentation/subtitle/value/name' });
  });
  it('closes scoped sources across reads and refuses them on all root pages', () => {
    const doc = scopedDocument();
    expect(compileCompositionDocument(doc).scopedSourceIds).toEqual(['source-dependent', 'source-scoped']);
    doc.pages[2].components = [textRead('source-dependent', ['value'])];
    expect(issues(doc)).toContainEqual({ code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/value' });
  });
  it('checks the dynamic entity and cross-modal scoped-source parameter types', () => {
    const doc = scopedDocument();
    doc.modals[0].parameters = { recordId: { type: 'number', optional: true } };
    expect(issues(doc)).toContainEqual({ code: 'binding_type', pointer: '/document/dataSources/2/entityId' });
    doc.modals[0].parameters = { recordId: { type: 'string', optional: true } };
    doc.modals[1].parameters = { recordId: { type: 'number', optional: true } };
    doc.modals[1].components = [textRead('source-dependent', ['value'])];
    expect(issues(doc)).toContainEqual({ code: 'invalid_combination', pointer: '/document/modals/1/components/0/props/value' });
  });
  it('resolves a request entity from its parameter in the current argument frame', () => {
    const inputs = {
      title: 'Dynamic', parameters: [{ name: 'entity', type: 'entity-id', value: { type: 'present-arg', name: 'recordId' } }],
      request: { type: 'entity-attribute', entityId: { type: 'param', name: 'entity' }, path: ['value'], responseShape: { kind: 'string' } },
      steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' },
    } satisfies PipelineInputs;
    const clock = { now: '2026-11-02T09:30:00', utcOffsetMinutes: -480, timeZone: 'America/Los_Angeles' };
    expect(resolveRequest(inputs, { clock, presentArgs: { recordId: 'sensor.demo_one' } })).toMatchObject({ entityId: { type: 'literal', value: 'sensor.demo_one' } });
    expect(resolveRequest(inputs, { clock, presentArgs: { recordId: 'sensor.demo_two' } })).toMatchObject({ entityId: { type: 'literal', value: 'sensor.demo_two' } });
  });
  it('keeps an adaptive column under either policy and isolates a pushed modal frame', () => {
    const doc = document(), id = doc.modals[0].id, second = doc.modals[1].id;
    doc.modals[0].presentation.adaptive = true;
    const state = reduceNavigation(doc, initialNav(doc), action(id, 'a'), undefined, true);
    const pushed = reduceNavigation(doc, state, { type: 'push', pageId: second, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' });
    expect(activeArguments(doc, pushed)).toEqual({ recordId: 'default' });
    const popped = reduceNavigation(doc, pushed, action(id, 'a', 'reject'), undefined, true);
    expect(popped.sheets[0].pages).toEqual([]);
    expect(activeArguments(doc, popped)).toEqual({ recordId: 'a' });
    expect(reduceNavigation(doc, state, action(id, 'b', 'reject'), undefined, true).sheets[0].id).not.toBe(state.sheets[0].id);
  });
  it('uses sheet policy on compact geometry even for adaptive modals', () => {
    const doc = document(), id = doc.modals[0].id, second = doc.modals[1].id;
    doc.modals[0].presentation.adaptive = true; doc.modals[1].presentation.adaptive = true;
    const state = reduceNavigation(doc, initialNav(doc), action(id, 'a'));
    expect(reduceNavigation(doc, state, action(id, 'b', 'reject'))).toBe(state);
    expect(reduceNavigation(doc, state, action(second, 'b', 'reject'))).toBe(state);
    const replaced = reduceNavigation(doc, state, action(second, 'b'));
    expect(replaced.sheets).toHaveLength(1);
    expect(replaced.sheets[0].modalId).toBe(second);
  });
  it('rejects an adaptive target while a non-adaptive sheet remains open on wide geometry', () => {
    const doc = document(), host = doc.modals[0].id, adaptive = doc.modals[1].id;
    doc.modals[1].presentation.adaptive = true;
    const open = reduceNavigation(doc, initialNav(doc), action(host, 'a'), undefined, true);
    expect(reduceNavigation(doc, open, action(adaptive, 'b', 'reject'), undefined, true)).toBe(open);
    expect(open.sheets[0].modalId).toBe(host);
  });
  it('clears popped frame arguments and writes an empty pushed modal frame', () => {
    const doc = document(), host = doc.modals[0].id, second = doc.modals[1].id;
    doc.modals.push({ ...structuredClone(doc.modals[1]), id: 'modal-third', parameters: { recordId: { type: 'string', optional: true } } }, { ...structuredClone(doc.modals[1]), id: 'modal-empty', parameters: undefined });
    const start = reduceNavigation(doc, initialNav(doc), action(host, 'a'));
    const push = (id: string) => ({ type: 'push' as const, pageId: id, arguments: {}, origin: 'sender' as const, duplicate: 'reuse-nearest' as const });
    const one = reduceNavigation(doc, start, push(second));
    expect(one.sheets[0].frameArguments).toEqual([{ recordId: 'default' }]);
    const back = reduceNavigation(doc, one, { type: 'back' });
    expect(back.sheets[0].frameArguments).toBeUndefined();
    const third = reduceNavigation(doc, back, push('modal-third'));
    expect(third.sheets[0].frameArguments).toEqual([{}]);
    expect(activeArguments(doc, third)).toEqual({});
    const empty = reduceNavigation(doc, back, push('modal-empty'));
    expect(empty.sheets[0].frameArguments).toEqual([{}]);
    expect(activeArguments(doc, empty)).toEqual({});
    const popped = reduceNavigation(doc, one, action(host, 'a'));
    expect(popped.sheets[0].frameArguments).toBeUndefined();
  });
});
