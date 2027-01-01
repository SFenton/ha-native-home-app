import { describe, expect, it, vi } from 'vitest';
import { ActionEngine, ActionError, type ActionToastOffer } from '../src/shared/composition/action-engine';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { extractServicePayload } from '../src/shared/composition/service-payload';
import type { Json } from '../src/shared/types';

describe('action engine', () => {
  it('captures sheet A scope for nested calls after sheet B dispatches', async () => {
    let sheet = 'A', release!: (value: Json) => void;
    const rows = [{ id: 'one' }], store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, rows: () => rows });
    const engine = new ActionEngine({ call: input => input.id === 'wait' ? new Promise(resolve => { release = resolve; }) : Promise.resolve({}), pipelineKey: id => `${id}:${sheet}`, environment: () => ({ read: () => ({ status: 'unavailable' }), item: { id: 'one' } }) }, store);
    const task = engine.sequence({ type: 'sequence', steps: [{ type: 'call-service', id: 'wait', domain: 'demo', service: 'wait' }, { type: 'call-service', id: 'remove', domain: 'demo', service: 'remove', optimistic: [{ target: { type: 'pipeline-item', sourceId: 'records', key: { field: 'id', value: { type: 'item', path: ['id'] } } }, op: 'remove', revertMs: 1000 }] }] });
    sheet = 'B'; await engine.call({ id: 'other', domain: 'demo', service: 'other', data: {}, response: false });
    release({}); await task;
    expect(store.project('records:A', rows)).toEqual([]);
    expect(store.project('records:B', rows)).toEqual(rows);
  });
  it('unwraps only at the host boundary and preserves null envelopes', () => {
    expect(extractServicePayload({ context: {} })).toBeNull();
    expect(extractServicePayload({ context: {}, response: null })).toBeNull();
    expect(extractServicePayload({ response: { service_response: { id: 42 } } })).toEqual({ id: 42 });
  });
  it('ignores duplicate controls and lets distinct controls send', async () => {
    const finish: ((value: {}) => void)[] = [];
    const call = vi.fn(() => new Promise<{}>(resolve => { finish.push(resolve); }));
    const engine = new ActionEngine({ call });
    const normalized = { id: 'call', domain: 'script', service: 'demo', data: {}, response: false };
    const first = engine.call(normalized, { controlKey: 'tile/open' });
    await Promise.resolve();
    expect((await engine.call(normalized, { controlKey: 'tile/open' })).state).toBe('ignored');
    const second = engine.call(normalized, { controlKey: 'tile/stop' });
    await Promise.resolve();
    expect(call).toHaveBeenCalledTimes(2);
    for (const resolve of finish) resolve({});
    expect((await first).state).toBe('succeeded');
    expect((await second).state).toBe('succeeded');
  });
  it('uses safe retries and keeps the same UUID', async () => {
    let count = 0;
    const call = vi.fn(async (_input: { id: string; service: string; target?: import('../src/shared/types').Json; data: import('../src/shared/types').Json; timeoutMs: number; response: boolean }) => { if (!count++) throw new ActionError('not-sent'); return {}; });
    const engine = new ActionEngine({ call, uuid: () => 'fixed', sleep: async () => {} });
    const result = await engine.call({ id: 'call', domain: 'script', service: 'demo', data: {}, response: false, retry: { attempts: 1, delayMs: 0 }, idempotencyKey: 'key' });
    expect(result.state).toBe('succeeded');
    expect(call.mock.calls).toHaveLength(2);
    expect(call.mock.calls[0][0]).toEqual(call.mock.calls[1][0]);
  });
  it('halts on an unhandled failure and does not run trailing steps', async () => {
    const call = vi.fn(async () => { throw new ActionError('rejected'); });
    const engine = new ActionEngine({ call });
    const outcome = await engine.sequence({ type: 'sequence', steps: [{ type: 'call-service', id: 'first', domain: 'script', service: 'demo' }, { type: 'set-local', stateId: 'demo', value: { type: 'boolean', value: true } }] });
    expect(outcome.state).toBe('failed');
    expect(call).toHaveBeenCalledTimes(1);
  });
  it('sends standalone opaque HTTP actions and evaluates sequence HTTP params from preceding results', async () => {
    const call = vi.fn(async () => ({}));
    const http = vi.fn(async (_request: { requestId: string; params: Json; body?: Json; response: boolean }) => ({ value: 'answer' }));
    const refresh = vi.fn(async () => {});
    const engine = new ActionEngine({ call, http, refresh });
    const request = { type: 'http-request' as const, requestId: 'demo-items', params: { id: { type: 'literal' as const, value: 42 } }, body: { type: 'literal' as const, value: { sent: true } }, refresh: ['rows'] };
    expect((await engine.http(request)).state).toBe('succeeded');
    expect(http).toHaveBeenLastCalledWith(expect.objectContaining({ requestId: 'demo-items', params: { id: 42 }, body: { sent: true }, response: false }));
    expect(refresh).toHaveBeenCalledWith({ sourceId: 'rows' });
    expect(call).not.toHaveBeenCalled();
    const outcome = await engine.sequence({ type: 'sequence', steps: [
      { ...request, id: 'first' },
      { type: 'http-request', id: 'second', requestId: 'demo-next', params: { value: { type: 'read', from: { type: 'result', operation: 'first', path: ['value'] }, as: 'string', missing: 'unavailable' } } },
    ] });
    expect(outcome.state).toBe('succeeded');
    expect(http).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'second', requestId: 'demo-next', params: { value: 'answer' }, response: true }));
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('skips or fails HTTP sequence steps without running subsequent steps', async () => {
    const http = vi.fn(async () => { throw new ActionError('rejected'); });
    const call = vi.fn(async () => ({}));
    const engine = new ActionEngine({ call, http });
    const request = { type: 'http-request' as const, requestId: 'demo-items', params: {} };
    expect((await engine.sequence({ type: 'sequence', steps: [{ ...request, when: { type: 'compare', op: 'eq', left: { type: 'literal', value: 1 }, right: { type: 'literal', value: 2 } } }, { type: 'call-service', domain: 'script', service: 'demo' }] })).state).toBe('succeeded');
    expect(http).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledOnce();
    expect((await engine.sequence({ type: 'sequence', steps: [request, { type: 'call-service', domain: 'script', service: 'demo' }] })).state).toBe('failed');
    expect(http).toHaveBeenCalledOnce();
    expect(call).toHaveBeenCalledOnce();
  });
  it('settles an explicitly cancelled queued HTTP operation without a late completion', async () => {
    const http = vi.fn(() => new Promise<Json>(() => {}));
    const engine = new ActionEngine({ call: async () => ({}), http });
    const task = engine.call({ id: 'request', domain: 'http', service: 'demo-items', http: { requestId: 'demo-items' }, data: {}, response: true, timeoutMs: 30_000 }, { queue: true });
    await Promise.resolve();
    engine.cancel('request');
    expect((await task).state).toBe('superseded');
    expect(engine.state('request')).toBe('idle');
  });
  it('layers targets and rejects only the failing owner', () => {
    const timers: (() => void)[] = [];
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const target = { type: 'entity' as const, id: 'light.demo', path: ['state'] };
    store.commit({ target, owner: { visualSite: 'tile', controlKey: 'open', generation: 1 }, value: 'on' }, 'off');
    store.commit({ target, owner: { visualSite: 'tile', controlKey: 'stop', generation: 1 }, value: 'off' }, 'off');
    expect(store.read(target)).toBe('on');
    store.reject({ visualSite: 'tile', controlKey: 'open', generation: 1 });
    expect(store.read(target)).toBeUndefined();
    expect(timers).toHaveLength(0);
  });
  it('prompts for sensitive Undo before sending and does not send when rejected', async () => {
    const sent = vi.fn(async () => ({})), confirm = vi.fn(async () => false);
    let toast: ActionToastOffer | undefined;
    const engine = new ActionEngine({ call: sent, confirm });
    const result = await engine.sequence({ type: 'sequence', steps: [{ type: 'set-local', stateId: 'demo', value: { type: 'boolean', value: true } }], undo: { message: { type: 'literal', value: 'Changed.' }, action: { steps: [{ type: 'call-service', id: 'unlock', domain: 'lock', service: 'unlock', confirmation: { type: 'additional', style: 'alert', title: 'Unlock?', confirmLabel: 'Unlock', cancelLabel: 'Cancel', destructive: true } }] } } }, { toast: offer => { toast = offer; } });
    expect(result.state).toBe('succeeded');
    expect(toast).toBeDefined();
    await toast!.run();
    expect(confirm).toHaveBeenCalledOnce();
    expect(sent).not.toHaveBeenCalled();
  });
  it('holds call layers until confirmation and honors when and viewer exemptions', async () => {
    let answer!: (value: boolean) => void;
    const sent = vi.fn(async () => ({})), confirm = vi.fn(() => new Promise<boolean>(resolve => { answer = resolve; }));
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} });
    const environment = () => ({ read: () => ({ status: 'unavailable' as const }), viewer: { userId: 'viewer' } });
    const engine = new ActionEngine({ call: sent, confirm, environment, target: () => 'light.demo' }, store);
    const confirmation = { type: 'additional' as const, style: 'alert' as const, title: 'Continue?', confirmLabel: 'Continue', cancelLabel: 'Cancel' as const, destructive: false };
    const call = { type: 'call-service' as const, id: 'first', domain: 'script', service: 'demo', confirmation, optimistic: [{ target: { type: 'ha-entity' as const, sourceId: 'source', path: ['state'] as ['state'] }, value: { type: 'literal' as const, value: 'on' }, revertMs: 1000 }] };
    const task = engine.sequence({ type: 'sequence', steps: [call] });
    expect(confirm).toHaveBeenCalledOnce();
    expect(store.entity('light.demo', ['state'])).toBeUndefined();
    expect(sent).not.toHaveBeenCalled();
    answer(true);
    expect((await task).state).toBe('succeeded');
    expect(sent).toHaveBeenCalledOnce();
    expect(store.entity('light.demo', ['state'])).toBe('on');
    const exempt = { ...call, confirmation: { ...confirmation, exemptUserIds: ['viewer'] } };
    await engine.sequence({ type: 'sequence', steps: [exempt] });
    const conditional = { ...call, confirmation: { ...confirmation, when: { type: 'compare' as const, op: 'eq' as const, left: { type: 'literal' as const, value: 1 }, right: { type: 'literal' as const, value: 2 } } } };
    await engine.sequence({ type: 'sequence', steps: [conditional] });
    expect(confirm).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledTimes(3);
  });
  it('evaluates failWhen and okWhen before accepting local layers', async () => {
    for (const predicate of ['failWhen', 'okWhen'] as const) {
      let base: Json = false;
      const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, local: () => ({ type: 'boolean', value: base as boolean }), setLocal: (_id, value) => { base = value.value; } });
      const engine = new ActionEngine({ call: async () => ({ value: 1 }), local: () => base, setLocal: (_id, value) => { base = value; } }, store);
      const result = await engine.sequence({ type: 'sequence', steps: [{ type: 'call-service', id: 'first', domain: 'script', service: 'demo', returnResponse: true, [predicate]: { type: 'compare', op: 'eq', left: { type: 'literal', value: 1 }, right: { type: 'literal', value: predicate === 'failWhen' ? 1 : 2 } }, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: { type: 'literal', value: true } }] }] });
      expect(result.state).toBe('failed');
      expect(base).toBe(false);
      expect(store.read({ type: 'local', id: 'demo' })).toBeUndefined();
    }
  });
  it('retains originating results and states while executing Undo', async () => {
    const sent = vi.fn(async (_input: { id: string; data: Json }) => ({ id: 42 }));
    let toast: ActionToastOffer | undefined;
    const engine = new ActionEngine({ call: sent });
    const outcome = await engine.sequence({ type: 'sequence', steps: [{ type: 'call-service', id: 'first', domain: 'script', service: 'demo', returnResponse: true }], undo: { message: { type: 'literal', value: 'Changed.' }, action: { steps: [{ type: 'call-service', id: 'undo', domain: 'script', service: 'demo', when: { type: 'operation', id: 'first', is: ['succeeded'] }, data: { type: 'object', fields: { value: { type: 'read', from: { type: 'result', operation: 'first', path: ['id'] }, as: 'number', missing: 'unavailable' } } } }] } } }, { toast: offer => { toast = offer; } });
    expect(outcome.state).toBe('succeeded');
    expect(toast).toBeDefined();
    await toast!.run();
    expect(sent.mock.calls[1][0]).toMatchObject({ id: 'undo', data: { value: 42 } });
  });
  it('isolates Undo rollback and show layers between two controls on the same site', async () => {
    const local = new Map<string, Json>([['a', false], ['b', false]]);
    const store = new GenericOptimisticStore({ now: () => 0, later: () => () => {}, local: id => { const value = local.get(id); return typeof value === 'boolean' ? { type: 'boolean', value } : undefined; }, setLocal: (id, value) => local.set(id, value.value) });
    const engine = new ActionEngine({ call: async () => ({}), local: id => local.get(id), setLocal: (id, value) => local.set(id, value) }, store);
    const offers = new Map<string, ActionToastOffer>();
    const entity = { type: 'entity' as const, id: 'light.demo_lamp', path: ['state'] };
    const base = [{ id: 'one', title: 'base' }];
    for (const id of ['a', 'b']) {
      const outcome = await engine.sequence({ type: 'sequence', steps: [
        { type: 'set-local', stateId: id, value: { type: 'boolean', value: true } },
        { type: 'show', optimistic: [{ target: { type: 'pipeline-item', sourceId: 'rows', key: { field: 'id', value: { type: 'literal', value: 'one' } } }, op: 'patch', fields: { title: { type: 'literal', value: id } }, revertMs: 1000 }] },
      ], undo: { message: { type: 'literal', value: 'Changed.' }, rollback: true } }, { controlKey: id, visualSite: 'site', toast: offer => { offers.set(id, offer); } });
      expect(outcome.state).toBe('succeeded');
      store.commit({ target: entity, owner: { visualSite: 'site', controlKey: id, generation: 1 }, value: id === 'a' ? 'on' : 'off', clearOn: 'confirmation' }, 'unknown');
    }
    expect(local.get('a')).toBe(true);
    expect(local.get('b')).toBe(true);
    expect(store.project('rows', base)).toEqual([{ id: 'one', title: 'b' }]);
    await offers.get('b')!.run();
    expect(local.get('a')).toBe(true);
    expect(local.get('b')).toBe(false);
    expect(store.read(entity)).toBe('on');
    expect(store.project('rows', base)).toEqual([{ id: 'one', title: 'a' }]);
    await offers.get('a')!.run();
    expect(local.get('a')).toBe(false);
    expect(store.read(entity)).toBeUndefined();
    expect(store.project('rows', base)).toEqual(base);
  });
});
