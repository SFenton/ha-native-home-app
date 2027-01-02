import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { createFlowSession, type FlowHost } from '../src/shared/composition/form-flow-engine';
import type { FormFlow } from '../src/shared/composition/form-flow';
import { evaluateOperand } from '../src/shared/composition/evaluator';
import { CompositionValidationError } from '../src/shared/composition/json';
import type { Json } from '../src/shared/types';

const literal = (value: string | number) => ({ type: 'literal' as const, value });
const corpus = (name: string) => JSON.parse(readFileSync(`contract/corpus/${name}.json`, 'utf8'));
const flow = (): FormFlow => corpus('accept/form-flow-options-from-pipeline-records').document.pages[2].components[0].props.flow;
const environment = { read: () => ({ status: 'unavailable' as const }) };
const host = (records: FlowHost['records']): FlowHost => ({ records, call: vi.fn(async () => ({})), now: () => new Date(), timeZone: 'UTC', uuid: () => 'id', refresh: async () => {} });

describe('W19 generic fixes', () => {
  it('compiles viewer name and tab badges, and rejects a scalar choice provider at the exact pointer', () => {
    expect(compileCompositionDocument(corpus('accept/viewer-name').document).capabilities).toContain('sh.viewer-name@1');
    expect(evaluateOperand({ type: 'viewer', field: 'name' }, { ...environment, viewer: { name: '  ' } })).toEqual({ status: 'unavailable' });
    expect(evaluateOperand({ type: 'viewer', field: 'name' }, { ...environment, viewer: { name: 'Alex' } })).toEqual({ status: 'value', value: 'Alex' });
    expect(compileCompositionDocument(corpus('accept/tab-badges').document).capabilities).toEqual(expect.arrayContaining(['sh.tab-badges@1', 'sh.badge-nodes@1']));
    expect(() => compileCompositionDocument(corpus('reject/form-flow-options-from-pipeline-value').document)).toThrow(CompositionValidationError);
    try { compileCompositionDocument(corpus('reject/form-flow-options-from-pipeline-value').document); } catch (error) {
      expect((error as CompositionValidationError).issues[0].pointer).toBe('/document/pages/2/components/0/props/flow/draft/0/optionsFrom/from/providerId');
    }
  });
  it.each([['ready-before', 'a', 'a'], ['ready-after', 'a', 'a'], ['not-listed', 'missing', undefined], ['numeric', 2, '2']])('buffers dynamic choice %s', (mode, value, expected) => {
    let ready = mode !== 'ready-after' && mode !== 'not-listed';
    const records = () => ({ state: ready ? 'ready' as const : 'loading' as const, records: [{ id: 'a' }, { id: 2 }] });
    const definition = flow(); definition.draft[0].initial = literal(value);
    const session = createFlowSession(definition, environment, host(records));
    if (!ready) { ready = true; session.reconcile(); }
    expect(session.snapshot().draft.choice).toBe(expected);
    if (expected === undefined) expect(session.snapshot().structured?.invalid).toContain('choice');
  });
  it('buffers a source-backed initial value that resolves while its choices are still loading', () => {
    let initial: 'loading' | 'a' = 'loading', ready = false;
    const definition = flow();
    definition.initialValues = { choice: { type: 'source', sourceId: 'initial', path: ['value'] } };
    const session = createFlowSession(definition, { read: () => initial === 'loading' ? { status: 'loading' } : { status: 'value', value: initial } },
      host(() => ({ state: ready ? 'ready' : 'loading', records: [{ id: 'a' }] })));
    expect(session.snapshot().draft.choice).toBeUndefined();
    initial = 'a';
    session.reconcile();
    expect(session.snapshot().draft.choice).toBeUndefined();
    expect(session.snapshot().structured?.invalid).toEqual([]);
    ready = true;
    session.reconcile();
    expect(session.snapshot().draft.choice).toBe('a');
    expect(session.snapshot().structured?.invalid).toEqual([]);
  });
  it('buffers a dynamic-only source-backed initial choice despite static options being available while loading', () => {
    let initial: 'loading' | 'd1' = 'loading', ready = false;
    const definition = flow();
    definition.draft[0].options = [{ value: 's1', label: 'S1' }];
    definition.initialValues = { choice: { type: 'source', sourceId: 'initial', path: ['value'] } };
    const session = createFlowSession(definition, { read: () => initial === 'loading' ? { status: 'loading' } : { status: 'value', value: initial } },
      host(() => ({ state: ready ? 'ready' : 'loading', records: [{ id: 'd1' }] })));
    expect(session.choiceOptions('choice')).toEqual([{ value: 's1', label: 'S1' }]);
    expect(session.snapshot().structured?.choices.choice).toBe('loading');
    initial = 'd1';
    session.reconcile();
    expect(session.snapshot().draft.choice).toBeUndefined();
    expect(session.snapshot().structured?.invalid).toEqual([]);
    ready = true;
    session.reconcile();
    expect(session.choiceOptions('choice')).toEqual([{ value: 'd1', label: 'd1' }]);
    expect(session.snapshot().draft.choice).toBe('d1');
    expect(session.snapshot().structured?.invalid).toEqual([]);
  });
  it.each(['ready', 'loading'] as const)('records an unlisted non-user initial choice when options are %s', state => {
    let ready = state === 'ready';
    const definition = flow();
    definition.draft[0].initial = literal('missing');
    const session = createFlowSession(definition, environment, host(() => ({ state: ready ? 'ready' : 'loading', records: [{ id: 'a' }] })));
    ready = true;
    session.reconcile();
    expect(session.snapshot().draft.choice).toBeUndefined();
    expect(session.snapshot().structured?.invalid).toContain('choice');
  });
  it('records an unlisted source-backed initial choice without applying a fallback', () => {
    const definition = flow();
    definition.initialValues = { choice: { type: 'source', sourceId: 'initial', path: ['value'] } };
    definition.draft[0].initial = literal('a');
    const read = (value: Json) => ({ status: 'value' as const, value });
    const session = createFlowSession(definition, { read: () => read('missing') }, host(() => ({ state: 'ready', records: [{ id: 'a' }] })));
    expect(session.snapshot().draft.choice).toBeUndefined();
    expect(session.snapshot().structured?.invalid).toContain('choice');
  });
  it('blocks primary submission when an optional dynamic choice becomes stale and empty', async () => {
    let records = [{ id: 'd1' }];
    const definition = flow();
    const hostCall = vi.fn(async () => ({}));
    const session = createFlowSession(definition, environment, {
      ...host(() => ({ state: records.length ? 'ready' : 'empty', records })), call: hostCall,
    });
    expect(session.snapshot().canSubmit).toBe(true);
    session.set('choice', 'd1');
    expect(session.snapshot().draft.choice).toBe('d1');
    records = [];
    session.reconcile();
    expect(session.snapshot().draft).not.toHaveProperty('choice');
    expect(session.snapshot().structured?.invalid).toContain('choice');
    expect(session.snapshot().canSubmit).toBe(false);
    await session.press('primary');
    expect(hostCall).not.toHaveBeenCalled();
    expect(session.snapshot().done).toBe(false);
    expect(session.snapshot().ops.save).toBe('idle');
    expect(session.snapshot().error).toBe('This choice is no longer available. Choose again.');
    records = [{ id: 'd1' }];
    session.reconcile();
    session.set('choice', 'd1');
    expect(session.snapshot().canSubmit).toBe(true);
    await session.press('primary');
    expect(hostCall).toHaveBeenCalledOnce();
    expect(session.snapshot().done).toBe(true);
  });
  it('touches early user edits and never overwrites them with an untouched onEnter assignment', () => {
    let ready = false;
    const definition = flow();
    definition.operations![0].assign = [{ key: 'choice', policy: 'untouched', value: literal('server') }];
    definition.steps[0].onEnter = [{ type: 'run', operation: 'save' }];
    const session = createFlowSession(definition, environment, host(() => ({ state: ready ? 'ready' : 'loading', records: [{ id: 'server' }, { id: 'user' }] })));
    session.set('choice', 'user');
    expect(session.snapshot().touched).toContain('choice');
    ready = true; session.reconcile();
    expect(session.snapshot().draft.choice).toBe('user');
    session.clear('choice');
    expect(session.snapshot().draft.choice).toBeUndefined();
  });
});
