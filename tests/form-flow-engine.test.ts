import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormFlow, FormFlowOperation } from '../src/shared/composition/form-flow';
import { createFlowSession, type FlowHost } from '../src/shared/composition/form-flow-engine';
import type { Environment } from '../src/shared/composition/evaluator';
import type { Json } from '../src/shared/types';

const literal = (value: Json) => ({ type: 'literal' as const, value });
const draft = (key: string, as: 'string' | 'number' | 'boolean' = 'string') =>
  ({ type: 'read' as const, from: { type: 'draft' as const, key }, as, missing: 'unavailable' as const });
const result = (operation: string, path: string[], as: 'string' | 'number' | 'boolean' = 'string') =>
  ({ type: 'read' as const, from: { type: 'result' as const, operation, path }, as, missing: 'unavailable' as const });
const environment: Environment = { read: () => ({ status: 'unavailable' }) };
const now = () => new Date('2026-01-31T12:00:00Z');
const operation = (id: string, extra: Partial<FormFlowOperation> = {}): FormFlowOperation => ({
  id, kind: 'response', service: `test.${id}`, target: undefined, data: [{ key: 'title', value: draft('title') }],
  timeoutSeconds: 1, mode: 'blocking', failureText: literal(`Failed ${id}`), ...extra,
});
const flow = (operations: FormFlowOperation[] = [operation('save')]): FormFlow => ({
  draft: [{ key: 'title', kind: 'text' }], operations,
  steps: [{ id: 'details', groups: [{ id: 'main', fields: [{ key: 'title', label: 'Title', control: 'text' }] }],
    primary: { label: literal('Save'), do: [{ type: 'run', operation: operations[0].id }] } }],
  submit: { operation: operations[0].id, done: { mode: 'confirm', title: literal('Done') } },
});
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const hostOf = (call: FlowHost['call']) => ({
  call, now, timeZone: 'UTC', uuid: vi.fn(() => '00000000-0000-4000-8000-000000000001'),
  refresh: vi.fn(async () => {}),
});

afterEach(() => vi.useRealTimers());

describe('form-flow engine', () => {
  it('guards every repeating mutation while disabled and while a blocking operation runs', async () => {
    const value = flow();
    value.draft.push({ key: 'rows', kind: 'records', maxItems: 3, fields: [{ key: 'name', kind: 'text' }] }, { key: 'enabled', kind: 'boolean', initial: literal(false) });
    value.steps[0].groups[0].fields.push({ key: 'rows', label: 'Rows', control: 'repeating-group', enabledWhen: { type: 'compare', op: 'eq', left: draft('enabled', 'boolean'), right: literal(true) }, repeat: { itemTitle: 'Row {n}', addLabel: 'Add', removeLabel: 'Remove', fields: [{ key: 'name', label: 'Name', control: 'text' }] } });
    const wait = deferred<Json>(), session = createFlowSession(value, environment, hostOf(() => wait.promise));
    session.addRow('rows'); expect(session.snapshot().draft.rows).toBeUndefined();
    session.set('enabled', true); session.addRow('rows');
    const id = (session.snapshot().draft.rows as { id: string }[])[0].id;
    session.set('enabled', false); session.setRow('rows', id, 'name', 'blocked'); session.removeRow('rows', id); session.moveRow('rows', id, 1); session.clearRow('rows', id, 'name');
    expect(session.snapshot().draft.rows).toEqual([{ id, values: {} }]);
    session.set('enabled', true); const running = session.press('primary'); session.addRow('rows'); expect(session.snapshot().draft.rows).toHaveLength(1); wait.resolve({}); await running;
  });
  it('queues work at four concurrent calls and starts the fifth when a slot opens', async () => {
    const waits = Array.from({ length: 5 }, () => deferred<Json>());
    const started: string[] = [];
    const ops = waits.map((_wait, index) => operation(`op${index}`, {
      mode: 'background', data: [], failureText: literal('Failed'),
    }));
    const value = flow(ops);
    value.steps[0].groups[0].fields.push({
      id: 'run-all', label: 'Run', control: 'button',
      do: ops.map(item => ({ type: 'run' as const, operation: item.id })),
    });
    const host = hostOf(op => {
      const index = Number(op.service.slice(-1));
      started.push(op.service);
      return waits[index].promise;
    });
    const session = createFlowSession(value, environment, host);
    await session.press('run-all');
    await vi.waitFor(() => expect(started).toHaveLength(4));
    waits[0].resolve({});
    await vi.waitFor(() => expect(started).toHaveLength(5));
    waits.slice(1).forEach(wait => wait.resolve({}));
  });

  it('drops stale generations and assigns only the newest response', async () => {
    const waits = [deferred<Json>(), deferred<Json>()];
    const value = flow([operation('save', {
      mode: 'background', assign: [{ key: 'title', policy: 'always', value: result('save', ['title']) }],
    })]);
    value.steps[0].groups[0].fields.push({ id: 'run', label: 'Run', control: 'button', do: [{ type: 'run', operation: 'save' }] });
    let call = 0;
    const session = createFlowSession(value, environment, hostOf(() => waits[call++].promise));
    session.set('title', 'First');
    await session.press('run');
    session.set('title', 'Second');
    await session.press('run');
    waits[0].resolve({ title: 'Stale' });
    await vi.waitFor(() => expect(session.snapshot().draft.title).toBe('Second'));
    waits[1].resolve({ title: 'Fresh' });
    await vi.waitFor(() => expect(session.snapshot().draft.title).toBe('Fresh'));
  });

  it('keeps a settled status when a chained operation is skipped', async () => {
    const value = flow([
      operation('first', { mode: 'background', status: [{ text: literal('Found it.'), severity: 'info' }], then: ['second'] }),
      operation('second', { mode: 'background', when: { type: 'exists', value: draft('missing') }, failureText: literal('Failed') }),
    ]);
    value.steps[0].groups[0].fields.push(
      { id: 'run', label: 'Run', control: 'button', do: [{ type: 'run', operation: 'first' }] },
      { id: 'run-second', label: 'Run second', control: 'button', do: [{ type: 'run', operation: 'second' }] },
    );
    const session = createFlowSession(value, environment, hostOf(async () => ({})));
    await session.press('run');
    await vi.waitFor(() => expect(session.snapshot().ops.second).toBe('skipped'));
    expect(session.snapshot().status).toEqual({ text: 'Found it.', severity: 'info' });
    await session.press('run-second');
    expect(session.snapshot().status).toEqual({ text: 'Found it.', severity: 'info' });
  });

  it('abandons an in-flight rerun when its when predicate skips', async () => {
    const late = deferred<Json>();
    const value = flow([operation('lookup', {
      mode: 'background', when: { type: 'exists', value: draft('title') },
      assign: [{ key: 'title', policy: 'always', value: result('lookup', ['title']) }],
    })]);
    value.steps[0].groups[0].fields.push({ id: 'run', label: 'Run', control: 'button', do: [{ type: 'run', operation: 'lookup' }] });
    const session = createFlowSession(value, environment, hostOf(() => late.promise));
    session.set('title', 'Current');
    await session.press('run');
    session.clear('title');
    await session.press('run');
    expect(session.snapshot().ops.lookup).toBe('skipped');
    late.resolve({ title: 'Late' });
    await vi.waitFor(() => expect(session.snapshot().ops.lookup).toBe('skipped'));
    expect(session.snapshot().draft.title).toBeUndefined();
  });

  it('times out calls and reports authored failure copy with fake timers', async () => {
    vi.useFakeTimers();
    const value = flow();
    const session = createFlowSession(value, environment, hostOf(() => new Promise(() => {})));
    const pressed = session.press('primary');
    await vi.advanceTimersByTimeAsync(1001);
    await pressed;
    expect(session.snapshot()).toMatchObject({ ops: { save: 'failed' }, error: 'Failed save', busy: false });
  });

  it('reuses equal ensure input while in flight and awaits it before submit', async () => {
    const prepare = deferred<Json>(), save = deferred<Json>();
    const value = flow([
      operation('prepare', { mode: 'background', data: [] }),
      operation('save', { data: [] }),
    ]);
    value.submit = {
      operation: 'save', ensure: ['prepare'], done: { mode: 'confirm', title: literal('Done') },
    };
    value.steps[0].primary.do = [{ type: 'run', operation: 'prepare' }];
    const calls: string[] = [];
    const host = hostOf(op => { calls.push(op.service); return op.service === 'test.prepare' ? prepare.promise : save.promise; });
    const session = createFlowSession(value, environment, host);
    await session.press('primary');
    value.steps[0].primary.do = [{ type: 'submit' }];
    const submitted = session.press('primary');
    await Promise.resolve();
    expect(calls).toEqual(['test.prepare']);
    prepare.resolve({});
    await vi.waitFor(() => expect(calls).toEqual(['test.prepare', 'test.save']));
    save.resolve({});
    await submitted;
    expect(session.snapshot().done).toBe(true);
  });

  it('restarts equal in-flight work unless reuse or ensure explicitly permits joining', async () => {
    const waits = [deferred<Json>(), deferred<Json>()];
    const value = flow([operation('lookup', { mode: 'background', data: [] })]);
    value.steps[0].primary.do = [{ type: 'run', operation: 'lookup' }];
    let call = 0;
    const started: Json[] = [];
    const session = createFlowSession(value, environment, hostOf(request => {
      started.push(request.data);
      return waits[call++].promise;
    }));
    await session.press('primary');
    await session.press('primary');
    expect(started).toHaveLength(2);
    waits[0].resolve({ stale: true });
    waits[1].resolve({ fresh: true });
  });

  it('omits unavailable operands and hides stale result data while an operation reruns', async () => {
    const source = [deferred<Json>(), deferred<Json>()];
    const value = flow([
      operation('source', { mode: 'background', data: [] }),
      operation('consume', { mode: 'background', data: [
        { key: 'missing', value: draft('missing') },
        { key: 'category', value: result('source', ['product', 'category']) },
        { pick: ['category'], from: { operation: 'source', path: ['product'] } },
      ] }),
    ]);
    value.draft.push({ key: 'missing', kind: 'text' });
    value.steps[0].groups[0].fields.push(
      { id: 'run-source', label: 'Source', control: 'button', do: [{ type: 'run', operation: 'source' }] },
      { id: 'run-consume', label: 'Consume', control: 'button', do: [{ type: 'run', operation: 'consume' }] },
    );
    let sourceCall = 0;
    const consumed: Json[] = [];
    const session = createFlowSession(value, environment, hostOf(request => {
      if (request.id === 'source') return source[sourceCall++].promise;
      consumed.push(request.data);
      return Promise.resolve({});
    }));
    await session.press('run-source');
    source[0].resolve({ product: { category: 'canned' } });
    await vi.waitFor(() => expect(session.snapshot().ops.source).toBe('succeeded'));
    await session.press('run-source');
    await session.press('run-consume');
    await vi.waitFor(() => expect(consumed).toEqual([{}]));
    source[1].resolve({ product: { category: 'fresh' } });
  });

  it('reuses idempotency UUIDs until evaluated submit data changes', async () => {
    const value = flow([operation('save', { idempotencyKey: 'idempotency_key' })]);
    value.steps[0].primary.do = [{ type: 'submit' }];
    const uuids = ['id-1', 'id-2'];
    const calls: Record<string, Json>[] = [];
    let attempt = 0;
    const host = hostOf(op => {
      calls.push(op.data as Record<string, Json>);
      if (attempt++ === 0) return Promise.reject(new Error('transport'));
      return Promise.resolve({});
    });
    host.uuid = vi.fn(() => uuids.shift()!);
    const session = createFlowSession(value, environment, host);
    session.set('title', 'Item');
    await session.press('primary');
    await session.press('primary');
    expect(calls[0].idempotency_key).toBe('id-1');
    expect(calls[1].idempotency_key).toBe('id-1');
    session.set('title', 'Changed');
    await session.press('primary');
    expect(calls[2].idempotency_key).toBe('id-2');
    expect(host.uuid).toHaveBeenCalledTimes(2);
  });

  it('adds calendar months by clamping to the last day and runs preset follow-ups', async () => {
    const value = flow();
    value.draft.push({ key: 'expiry', kind: 'date' }, { key: 'hasExpiry', kind: 'boolean' });
    value.steps[0].groups[0].fields.push({
      id: 'month', label: 'Month', control: 'button',
      do: [
        { type: 'set', key: 'expiry', value: { type: 'today', add: { months: 1 } } },
        { type: 'set', key: 'hasExpiry', value: { type: 'operand', value: literal(true) } },
      ],
    });
    const session = createFlowSession(value, environment, hostOf(async () => ({})));
    await session.press('month');
    expect(session.snapshot().draft).toMatchObject({ expiry: '2026-02-28', hasExpiry: true });
  });

  it('covers guarded controls, exits, subscriptions and capture without a fixed field id', async () => {
    const value = flow([operation('save', { mode: 'background' })]);
    value.steps[0].secondary = {
      label: literal('Clear'),
      do: [{ type: 'set', key: 'title', value: { type: 'operand', value: literal('Secondary') } }],
    };
    value.steps[0].groups[0].fields.push({
      id: 'photo', label: 'Photo note', control: 'note', value: literal('Not a capture field'),
    }, {
      id: 'picture-input', label: 'Picture', control: 'camera',
      camera: { type: 'photo', maxSide: 1600, quality: 0.8, shutterLabel: 'Read', onCapture: [{ type: 'run', operation: 'save' }] },
    });
    value.operations![0].data = [{ key: 'image', value: {
      type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable',
    } }];
    const call = deferred<Json>();
    const called = vi.fn(() => call.promise);
    const host = hostOf(called);
    const session = createFlowSession(value, environment, host);
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    await session.press('secondary');
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    await session.capture('data:image/jpeg;base64,AAA=');
    await vi.waitFor(() => expect(called).toHaveBeenCalledWith(expect.objectContaining({
      id: 'save', data: { image: 'data:image/jpeg;base64,AAA=' },
    })));
    expect(session.exit()).toEqual({ action: 'close' });
    expect(session.snapshot().ops.save).toBe('idle');
    expect(session.exit()).toEqual({ action: 'close' });
    session.set('title', 'Ignored');
  });

  it('confirms a busy exit and abandons the operation only after close', async () => {
    const wait = deferred<Json>();
    const value = flow([operation('save', {
      assign: [{ key: 'title', policy: 'always', value: result('save', ['title']) }],
      exitWhileBusy: 'confirm',
    })]);
    value.exit = {
      whileBusy: 'cancel',
      confirm: { title: 'Stop Waiting?', message: 'The item may still save.', confirmLabel: 'Stop' },
      withChanges: 'confirm',
    };
    const session = createFlowSession(value, environment, hostOf(() => wait.promise));
    const pressed = session.press('primary');
    await vi.waitFor(() => expect(session.snapshot().busy).toBe(true));
    expect(session.exit()).toEqual({
      action: 'confirm', title: 'Stop Waiting?', message: 'The item may still save.', confirmLabel: 'Stop',
    });
    expect(session.snapshot().ops.save).toBe('running');
    expect(session.exit({ confirmed: true })).toEqual({ action: 'close' });
    expect(session.snapshot().ops.save).toBe('idle');
    wait.resolve({ title: 'Late' });
    await pressed;
    expect(session.snapshot().draft.title).toBeUndefined();
    expect(session.exit()).toEqual({ action: 'close' });
  });

  it('keeps an existing status when a silent background failure settles', async () => {
    const quiet = deferred<Json>();
    const value = flow([
      operation('quiet', { mode: 'background', data: [], failureText: literal('') }),
      operation('message', { mode: 'background', data: [], status: [{ text: literal('Kept'), severity: 'info' }] }),
    ]);
    value.steps[0].groups[0].fields.push(
      { id: 'quiet', label: 'Quiet', control: 'button', do: [{ type: 'run', operation: 'quiet' }] },
      { id: 'message', label: 'Message', control: 'button', do: [{ type: 'run', operation: 'message' }] },
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const session = createFlowSession(value, environment, hostOf(request =>
      request.id === 'quiet' ? quiet.promise : Promise.resolve({})));
    await session.press('quiet');
    await session.press('message');
    await vi.waitFor(() => expect(session.snapshot().status).toEqual({ text: 'Kept', severity: 'info' }));
    quiet.reject(new Error('transport'));
    await vi.waitFor(() => expect(session.snapshot().ops.quiet).toBe('failed'));
    expect(session.snapshot().status).toEqual({ text: 'Kept', severity: 'info' });
    expect(warn).toHaveBeenCalled();
  });

  it('refuses invalid targets and payloads larger than the flow limits', async () => {
    const calls = vi.fn(async () => ({}));
    const invalidTarget = flow([operation('bad', { target: literal('not-an-object') })]);
    const targetSession = createFlowSession(invalidTarget, environment, hostOf(calls));
    await targetSession.press('primary');
    expect(targetSession.snapshot().ops.bad).toBe('failed');
    expect(calls).not.toHaveBeenCalled();

    const bigRequest = flow([operation('request', {
      data: [{ key: 'payload', value: literal('x'.repeat(2 * 1024 * 1024 + 1)) }],
    })]);
    const requestSession = createFlowSession(bigRequest, environment, hostOf(calls));
    await requestSession.press('primary');
    expect(requestSession.snapshot().ops.request).toBe('failed');
    expect(calls).not.toHaveBeenCalled();

    const bigResponse = flow([operation('response')]);
    const responseSession = createFlowSession(bigResponse, environment, hostOf(async () =>
      ({ payload: 'x'.repeat(256 * 1024 + 1) })));
    await responseSession.press('primary');
    expect(responseSession.snapshot().ops.response).toBe('failed');
  });

  it('clears a refresh timeout as soon as refresh succeeds', async () => {
    vi.useFakeTimers();
    const value = flow([operation('save')]);
    value.steps[0].primary.do = [{ type: 'submit' }];
    value.submit.refresh = [{ sourceId: 'inventory' }];
    const host = hostOf(async () => ({}));
    host.refresh = vi.fn(async () => {});
    const session = createFlowSession(value, environment, host);
    await session.press('primary');
    expect(session.snapshot().done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('refuses empty and whitespace required text with requiresText', async () => {
    const value = flow();
    value.steps[0].primary.do = [{ type: 'submit' }];
    value.steps[0].groups[0].fields[0].required = true;
    value.submit.requires = { type: 'exists', value: draft('title') };
    value.submit.requiresText = literal('Enter a title.');
    const calls = vi.fn(async () => ({}));
    const session = createFlowSession(value, environment, hostOf(calls));
    session.set('title', '   ');
    await session.press('primary');
    expect(session.snapshot()).toMatchObject({ error: 'Enter a title.', ops: { save: 'idle' }, canSubmit: true });
    expect(session.snapshot().status).toEqual({ text: 'Enter a title.', severity: 'error' });
    expect(calls).not.toHaveBeenCalled();
  });

  it('ignores required fields on steps the user has not visited', async () => {
    const value = flow();
    value.steps[0].primary.do = [{ type: 'submit' }];
    value.steps.push({
      id: 'later', groups: [{ id: 'later-main', fields: [{ key: 'other', label: 'Other', control: 'text', required: true }] }],
      primary: { label: literal('Save'), do: [{ type: 'submit' }] },
    });
    value.draft.push({ key: 'other', kind: 'text' });
    const calls = vi.fn(async () => ({}));
    const session = createFlowSession(value, environment, hostOf(calls));
    await session.press('primary');
    expect(session.snapshot()).toMatchObject({ done: true, error: null });
    expect(calls).toHaveBeenCalledOnce();
  });

  it('refuses a required submit with generic copy and bounds refresh work to ten seconds', async () => {
    vi.useFakeTimers();
    const value = flow([operation('save')]);
    value.steps[0].groups[0].fields[0].required = true;
    value.submit.refresh = [{ sourceId: 'inventory' }];
    value.steps[0].primary.do = [{ type: 'submit' }];
    const host = hostOf(async () => ({}));
    host.refresh = vi.fn(() => new Promise(() => {}));
    const session = createFlowSession(value, environment, host);
    await session.press('primary');
    expect(session.snapshot()).toMatchObject({ error: 'Title is required.', ops: { save: 'idle' }, canSubmit: true });
    expect(session.snapshot().status).toEqual({ text: 'Title is required.', severity: 'error' });
    session.set('title', 'Ready');
    const pressed = session.press('primary');
    await vi.advanceTimersByTimeAsync(10_100);
    await pressed;
    expect(session.snapshot().done).toBe(true);
    expect(host.refresh).toHaveBeenCalledWith({ sourceId: 'inventory' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
