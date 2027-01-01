import { ActionEngine, ActionError, type ActionOutcome, type ActionToastOffer } from '../src/shared/composition/action-engine';
import type { SequenceAction } from '../src/shared/composition/action-schema';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { extractServicePayload } from '../src/shared/composition/service-payload';
import type { Environment } from '../src/shared/composition/evaluator';
import type { Json } from '../src/shared/types';
import type { CallService } from '../src/shared/composition/expression';

type Call = { id: string; domain: string; service: string; data: Json; response: boolean; optimistic?: CallService['optimistic']; retry?: { attempts: 1 | 2 | 3; delayMs: number }; retrySafe?: boolean; idempotencyKey?: string };
export interface ActionEvaluationCase {
  format: number; name: string; subject: { kind: string; steps: SequenceAction['steps']; undo?: SequenceAction['undo']; calls?: Call[]; site?: string };
  events: ({ start?: boolean; settle?: string; error?: 'not-sent' | 'timeout' | 'transport' | 'rejected'; tick?: number; live?: { id: string; path: string[]; value: Json }; publish?: { source: string; rows: Json[] }; choose?: string; confirm?: boolean; undo?: boolean; revision?: number; local?: { id: string; value: Json } })[];
  expected: { state: string; sent?: string[]; pending?: boolean; failed?: boolean; local?: Json; projected?: Json[]; toast?: boolean; failure?: string };
}
export async function runActionEvaluation(entry: ActionEvaluationCase): Promise<ActionEvaluationCase['expected']> {
  let now = 0, revision = 0, toast: ActionToastOffer | undefined, failure: string | undefined;
  const sent: string[] = [], pending = new Map<string, { resolve(value: Json): void; reject(error: unknown): void }[]>(), timers = new Set<{ at: number; fn(): void }>();
  const local = new Map<string, Json>([['demo', false]]), live = new Map<string, Json>([['light.demo/state', 'off']]);
  const store = new GenericOptimisticStore({ now: () => now, later: (ms, fn) => { const item = { at: now + ms, fn }; timers.add(item); return () => timers.delete(item); }, local: id => { const val = local.get(id); return typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' ? { type: typeof val, value: val } as import('../src/shared/composition/shell').LocalValue : undefined; }, setLocal: (id, value) => local.set(id, value.value) });
  const read = (source: string, path: string[]): ReturnType<Environment['read']> => { const val = live.get(`${source}/${path.join('/')}`); return val === undefined ? { status: 'unavailable' } : { status: 'value', value: val }; };
  let confirmed: boolean | undefined, chosen: string | undefined;
  const confirmations: ((value: boolean) => void)[] = [], choices: ((value: string | undefined) => void)[] = [];
  const engine = new ActionEngine({ now: () => now, revision: () => revision, later: (ms, fn) => { const item = { at: now + ms, fn }; timers.add(item); return () => timers.delete(item); }, sleep: async () => {}, uuid: () => '00000000-0000-4000-8000-000000000001',
    environment: () => ({ read, action: undefined }), liveEnvironment: () => ({ read }), local: id => local.get(id), setLocal: (id, value) => local.set(id, value),
    target: source => source === 'source' ? 'light.demo' : source,
    call: input => { sent.push(input.id); return new Promise((resolve, reject) => { const list = pending.get(input.id) ?? []; list.push({ resolve, reject }); pending.set(input.id, list); }); },
    confirm: () => confirmed === undefined ? new Promise(resolve => confirmations.push(resolve)) : Promise.resolve(confirmed),
    choose: () => chosen === undefined ? new Promise(resolve => choices.push(resolve)) : Promise.resolve(chosen),
    failure: message => { failure = message; },
  }, store);
  let task: Promise<ActionOutcome> | undefined, outcome: ActionOutcome | undefined;
  let records: Json[] = [{ id: 'one', text: 'old' }];
  const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  const start = () => { task = engine.sequence({ type: 'sequence', steps: entry.subject.steps, undo: entry.subject.undo }, { controlKey: entry.subject.site ?? 'tile', visualSite: entry.subject.site ?? 'tile', toast: offer => { toast = offer; } }); void task.then(value => { outcome = value; }); };
  for (const event of entry.events) {
    if (event.start) start();
    if (event.settle) {
      const match = pending.get(event.settle)?.shift();
      if (!match) throw new Error(`${entry.name}: no call for ${event.settle}`);
      if (event.error) match.reject(new ActionError(event.error)); else if (event.settle === 'response') match.resolve(extractServicePayload({ response: { service_response: { id: 42 } } })); else match.resolve({});
    }
    if (event.tick !== undefined) {
      const end = now + event.tick;
      for (const item of [...timers].sort((a, b) => a.at - b.at)) if (item.at <= end) { now = item.at; timers.delete(item); item.fn(); }
      now = end;
    }
    if (event.live) { live.set(`${event.live.id}/${event.live.path.join('/')}`, event.live.value); store.live({ type: 'entity', id: event.live.id, path: event.live.path }, event.live.value); }
    if (event.publish) { records = event.publish.rows; store.sourcePublished(event.publish.source, records); }
    if (event.choose) { chosen = event.choose; for (const resolve of choices.splice(0)) resolve(chosen); }
    if (event.confirm !== undefined) { confirmed = event.confirm; for (const resolve of confirmations.splice(0)) resolve(confirmed); }
    if (event.revision !== undefined) revision = event.revision;
    if (event.local) local.set(event.local.id, event.local.value);
    if (event.undo) void toast?.run();
    await flush();
  }
  if (entry.subject.calls) for (const call of entry.subject.calls) {
    const key = call.id;
    if (entry.name.includes('distinct-controls')) {
      void engine.call(call, { controlKey: `${key}/open`, visualSite: 'tile' });
      void engine.call(call, { controlKey: `${key}/stop`, visualSite: 'tile' });
    } else if (entry.name.includes('double-tap')) {
      void engine.call(call, { controlKey: 'tile', visualSite: 'tile' });
      outcome = await engine.call(call, { controlKey: 'tile', visualSite: 'tile' });
    } else if (entry.name.includes('latest-wins')) {
      const old = engine.call(call, { controlKey: 'tile', visualSite: 'tile', policy: 'latest' });
      const next = engine.call(call, { controlKey: 'tile', visualSite: 'tile', policy: 'latest' });
      pending.get(call.id)?.shift()?.resolve({});
      pending.get(call.id)?.shift()?.resolve({});
      await old; outcome = await next;
    } else {
      task = engine.call(call, { controlKey: 'tile', visualSite: 'tile' });
      void task.then(value => { outcome = value; });
    }
  }
  if (task) { await flush(); if (outcome) await task; }
  const projected = store.project('pipeline', records);
  return { state: outcome?.state ?? 'running', ...(sent.length ? { sent } : {}), ...(store.isPending(entry.subject.site ?? 'tile') ? { pending: true } : {}), ...(store.isFailed(entry.subject.site ?? 'tile') ? { failed: true } : {}), ...(local.get('demo') !== false || entry.name.includes('local-') || entry.name.includes('undo-rollback') ? { local: local.get('demo') } : {}), ...(projected.length !== records.length || JSON.stringify(projected) !== JSON.stringify(records) ? { projected } : {}), ...(toast ? { toast: true } : {}), ...(failure ? { failure } : {}) };
}
