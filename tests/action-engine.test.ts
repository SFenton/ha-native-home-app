import { describe, expect, it, vi } from 'vitest';
import { ActionEngine, ActionError } from '../src/shared/composition/action-engine';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { extractServicePayload } from '../src/shared/composition/service-payload';

describe('action engine', () => {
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
});
