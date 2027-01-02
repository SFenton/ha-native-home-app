import { ActionEngine, ActionError, type ActionOutcome, type ActionToastOffer, type DuplicatePolicy } from '../src/shared/composition/action-engine';
import type { SequenceAction } from '../src/shared/composition/action-schema';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { extractServicePayload } from '../src/shared/composition/service-payload';
import { createFlowSession, type FlowSession } from '../src/shared/composition/form-flow-engine';
import type { FormFlow } from '../src/shared/composition/form-flow';
import type { Environment } from '../src/shared/composition/evaluator';
import type { Json } from '../src/shared/types';
import type { CallService } from '../src/shared/composition/expression';

type Call = { id: string; domain: string; service: string; data: Json; response: boolean; optimistic?: CallService['optimistic']; retry?: { attempts: 1 | 2 | 3; delayMs: number }; retrySafe?: boolean; idempotencyKey?: string };
type Read = { id: string; path: string[] };
type Dispatch = { id: string; controlKey?: string; visualSite?: string; policy?: DuplicatePolicy };
type Sequence = { steps: SequenceAction['steps']; undo?: SequenceAction['undo']; controlKey?: string; visualSite?: string };
type Observed = { state: string; sent?: string[]; pending?: boolean; failed?: boolean; sending?: boolean; local?: Json; locals?: Record<string, Json>; projected?: Json[]; toast?: boolean; failure?: string; prompts?: string[]; entity?: Json; results?: Json[]; requests?: { id: string; data: Json }[]; form?: string };
export interface ActionEvaluationCase {
  format: number; name: string;
  subject: { kind: string; steps: SequenceAction['steps']; undo?: SequenceAction['undo']; sequences?: Record<string, Sequence>; calls?: Call[]; site?: string; form?: FormFlow; refresh?: 'hang'; initial?: { local?: Record<string, Json>; live?: { id: string; path: string[]; value: Json }[]; rows?: Json[] }; read?: Read; observeLocal?: boolean; observeLocals?: string[]; observePrompts?: boolean; observePending?: boolean; observeFailed?: boolean; observeSending?: boolean; observeProjected?: boolean; observeResults?: boolean; observeRequests?: boolean };
  events: ({ start?: boolean; sequence?: string; call?: string | Dispatch; settle?: string; response?: Json; unwrap?: boolean; error?: 'not-sent' | 'timeout' | 'transport' | 'rejected'; tick?: number; live?: { id: string; path: string[]; value: Json }; publish?: { source: string; rows: Json[]; change?: 'replace' | 'append'; complete?: boolean }; choose?: string; confirm?: boolean; undo?: boolean; revision?: number; local?: { id: string; value: Json }; openForm?: boolean; closeForm?: boolean; press?: string; set?: { key: string; value: Json }; expect?: Partial<Observed> })[];
  expected: Observed;
}

export async function runActionEvaluation(entry: ActionEvaluationCase): Promise<Observed> {
  let now = 0, revision = 0, toast: ActionToastOffer | undefined, failure: string | undefined;
  const sent: string[] = [], prompts: string[] = [], results: Json[] = [], requests: { id: string; data: Json }[] = [];
  const pending = new Map<string, { resolve(value: Json): void; reject(error: unknown): void }[]>(), timers = new Set<{ at: number; fn(): void }>();
  const local = new Map<string, Json>([['demo', false], ...Object.entries(entry.subject.initial?.local ?? {})]);
  const live = new Map<string, Json>([['light.demo/state', 'off']]);
  const liveKey = (id: string, path: string[]) => `${id}/${path.join('/')}`;
  for (const value of entry.subject.initial?.live ?? []) live.set(liveKey(value.id, value.path), value.value);
  const later = (ms: number, fn: () => void) => { const item = { at: now + ms, fn }; timers.add(item); return () => timers.delete(item); };
  const store = new GenericOptimisticStore({ now: () => now, later, rows: () => entry.subject.initial?.rows ?? [{ id: 'one', text: 'old' }], local: id => { const val = local.get(id); return typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' ? { type: typeof val, value: val } as import('../src/shared/composition/shell').LocalValue : undefined; }, setLocal: (id, value) => local.set(id, value.value) });
  const read = (source: string, path: string[]): ReturnType<Environment['read']> => { const val = live.get(liveKey(source, path)); return val === undefined ? { status: 'unavailable' } : { status: 'value', value: val }; };
  let confirmed: boolean | undefined, chosen: string | undefined;
  const confirmations: ((value: boolean) => void)[] = [], choices: ((value: string | undefined) => void)[] = [];
  const call = (input: { id: string; data: Json }) => { sent.push(input.id); requests.push({ id: input.id, data: input.data }); return new Promise<Json>((resolve, reject) => { const list = pending.get(input.id) ?? []; list.push({ resolve, reject }); pending.set(input.id, list); }); };
  const engine = new ActionEngine({ now: () => now, revision: () => revision, later, sleep: async () => {}, uuid: () => '00000000-0000-4000-8000-000000000001',
    environment: () => ({ read, action: undefined }), liveEnvironment: () => ({ read }), local: id => local.get(id), setLocal: (id, value) => local.set(id, value),
    target: source => source === 'source' ? 'light.demo' : source, call,
    refresh: () => entry.subject.refresh === 'hang' ? new Promise<void>(() => {}) : Promise.resolve(),
    confirm: step => { prompts.push(step.id ?? step.title); return confirmed === undefined ? new Promise(resolve => confirmations.push(resolve)) : Promise.resolve(confirmed); },
    choose: () => chosen === undefined ? new Promise(resolve => choices.push(resolve)) : Promise.resolve(chosen),
    failure: message => { failure = message; },
  }, store);
  let task: Promise<ActionOutcome> | undefined, undoTask: Promise<void> | undefined, outcome: ActionOutcome | undefined, recorded: ActionOutcome | undefined, form: FlowSession | undefined;
  let records: Json[] = entry.subject.initial?.rows ?? [{ id: 'one', text: 'old' }];
  const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
  const track = (promise: Promise<ActionOutcome>) => {
    task = promise;
    void promise.then(value => { if (task === promise) outcome = value; });
  };
  const start = (name?: string) => {
    const subject = name === undefined ? entry.subject : entry.subject.sequences?.[name];
    if (!subject) throw new Error(`${entry.name}: no sequence ${name}`);
    const controlKey = 'controlKey' in subject ? subject.controlKey : undefined;
    const site = 'visualSite' in subject ? subject.visualSite : undefined;
    track(engine.sequence({ type: 'sequence', steps: subject.steps, undo: subject.undo }, { controlKey: controlKey ?? entry.subject.site ?? 'tile', visualSite: site ?? entry.subject.site ?? 'tile', toast: offer => { toast = offer; } }));
  };
  const openForm = () => {
    if (!entry.subject.form) throw new Error(`${entry.name}: no form subject`);
    form = createFlowSession(entry.subject.form, { read }, { call: input => call(input), now: () => new Date(now), timeZone: 'UTC', uuid: () => '00000000-0000-4000-8000-000000000001', refresh: async () => {} });
  };
  const observed = (): Observed => {
    const projected = store.project('pipeline', records);
    const state = form ? (form.snapshot().done ? 'succeeded' : Object.values(form.snapshot().ops).some(value => value === 'running') ? 'running' : Object.values(form.snapshot().ops).some(value => value === 'failed') ? 'failed' : 'idle') : outcome?.state ?? 'running';
    return { state, ...(sent.length ? { sent: [...sent] } : {}), ...(store.isPending(entry.subject.site ?? 'tile') || entry.subject.observePending ? { pending: store.isPending(entry.subject.site ?? 'tile') } : {}), ...(store.isFailed(entry.subject.site ?? 'tile') || entry.subject.observeFailed ? { failed: store.isFailed(entry.subject.site ?? 'tile') } : {}), ...(entry.subject.observeSending ? { sending: engine.isSending(entry.subject.site ?? 'tile') } : {}), ...(entry.subject.observeLocal ? { local: local.get('demo') ?? null } : {}), ...(entry.subject.observeLocals ? { locals: Object.fromEntries(entry.subject.observeLocals.map(id => [id, local.get(id) ?? null])) } : {}), ...(entry.subject.observeProjected || JSON.stringify(projected) !== JSON.stringify(records) ? { projected } : {}), ...(toast ? { toast: true } : {}), ...(failure ? { failure } : {}), ...(entry.subject.observePrompts ? { prompts: [...prompts] } : {}), ...(entry.subject.read ? { entity: store.entity(entry.subject.read.id, entry.subject.read.path) ?? null } : {}), ...(entry.subject.observeResults ? { results: [...results] } : {}), ...(entry.subject.observeRequests ? { requests: [...requests] } : {}), ...(form ? { form: form.snapshot().step } : {}) };
  };
  const assert = (expected: Partial<Observed>) => {
    const actual = observed();
    for (const [key, value] of Object.entries(expected)) {
      const found = key === 'sent' || key === 'prompts' || key === 'results' ? actual[key as 'sent' | 'prompts' | 'results'] ?? [] : key === 'pending' || key === 'failed' || key === 'sending' ? actual[key] ?? false : actual[key as keyof Observed];
      if (JSON.stringify(found) !== JSON.stringify(value)) throw new Error(`${entry.name}: ${key}: expected ${JSON.stringify(value)}, got ${JSON.stringify(found)}`);
    }
  };
  for (const event of entry.events) {
    if (event.start) start(event.sequence);
    if (event.call !== undefined) {
      const dispatch = typeof event.call === 'string' ? { id: event.call } : event.call;
      const target = entry.subject.calls?.find(value => value.id === dispatch.id);
      if (!target) throw new Error(`${entry.name}: no call ${dispatch.id}`);
      track(engine.call(target, { controlKey: dispatch.controlKey ?? 'tile', visualSite: dispatch.visualSite ?? 'tile', policy: dispatch.policy }));
    }
    if (event.settle) {
      const match = pending.get(event.settle)?.shift();
      if (!match) throw new Error(`${entry.name}: no call for ${event.settle}`);
      if (event.error) match.reject(new ActionError(event.error));
      else { const response = Object.hasOwn(event, 'response') ? event.response! : {}; match.resolve(event.unwrap ? extractServicePayload(response) : response); }
    }
    if (event.tick !== undefined) {
      const end = now + event.tick;
      for (const item of [...timers].sort((a, b) => a.at - b.at)) if (item.at <= end) { now = item.at; timers.delete(item); item.fn(); }
      now = end;
    }
    if (event.live) { live.set(liveKey(event.live.id, event.live.path), event.live.value); store.live({ type: 'entity', id: event.live.id, path: event.live.path }, event.live.value); }
    if (event.publish) { records = event.publish.rows; store.sourcePublished(event.publish.source, records, event.publish.change, event.publish.complete); }
    if (event.choose) { chosen = event.choose; for (const resolve of choices.splice(0)) resolve(chosen); }
    if (event.confirm !== undefined) { confirmed = event.confirm; for (const resolve of confirmations.splice(0)) resolve(confirmed); }
    if (event.revision !== undefined) revision = event.revision;
    if (event['local']) local.set(event['local'].id, event['local'].value);
    if (event.undo) undoTask = toast?.run();
    if (event.openForm) openForm();
    if (event.closeForm) { form?.close(); form = undefined; }
    if (event.press) { if (!form) throw new Error(`${entry.name}: no open form`); void form.press(event.press); }
    if (event.set) { if (!form) throw new Error(`${entry.name}: no open form`); form.set(event.set.key, event.set.value); }
    await flush();
    if (entry.subject.observeResults && outcome && outcome !== recorded && outcome.result !== undefined) { results.push(outcome.result); recorded = outcome; }
    if (event.expect) assert(event.expect);
  }
  if (outcome && task) await task;
  if (undoTask) await flush();
  form?.close();
  return observed();
}
