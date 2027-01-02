import type { Json } from '../types';
import { asksFirst, evaluateOperand, evaluatePredicate, type Environment } from './evaluator';
import type { FormFlowOperation } from './form-flow';
import type { CallService } from './expression';
import { ACTION_LIMITS, localOperand, localScalar, revertMs, type ActionStep, type SequenceAction, type UndoSpec } from './action-schema';
import type { GenericOptimisticStore, OptimisticOwner, OptimisticTarget } from './optimistic-store';
import { acceptsLocalValue, type LocalField } from './shell';
import type { HttpRequestRef } from './http-request';

export interface UploadPayload { id: string; identity: string; data: Uint8Array; contentType: string; filename: string }

export type AttemptState = 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped' | 'cancelled';
export type FailureKind = 'not-sent' | 'timeout' | 'transport' | 'rejected' | 'response';
export class ActionError extends Error { constructor(readonly kind: FailureKind) { super(kind); } }
export type DuplicatePolicy = 'ignore' | 'latest' | 'reuse' | 'replace';
export interface NormalizedCall {
  id: string; domain: string; service: string; target?: Json; data: Json; response: boolean; timeoutMs?: number;
  http?: { requestId: string; body?: Json; upload?: UploadPayload };
  retrySafe?: boolean; retry?: { attempts: number; delayMs: number }; idempotencyKey?: string; optimistic?: CallService['optimistic'];
  failureText?: string; ok?: boolean; accept?(result: Json): boolean; policy?: DuplicatePolicy; fingerprint?: string;
  failureMessage?(result?: Json): string;
}
export interface ActionHost {
  call(call: { id: string; service: string; target?: Json; data: Json; timeoutMs: number; response: boolean }): Promise<Json>;
  http?(call: { id: string; requestId: string; params: Json; body?: Json; upload?: UploadPayload; timeoutMs: number; response: boolean }): Promise<Json>;
  now?(): number; later?(ms: number, callback: () => void): () => void; sleep?(ms: number): Promise<void>;
  uuid?(): string; revision?(): number; environment?(): Environment; liveEnvironment?(): Environment;
  player?(sourceId: string, command: string): Promise<ActionOutcome>;
  refresh?(target: { sourceId?: string; providerId?: string }): Promise<void>;
  pipelineKey?(sourceId: string): string;
  confirm?(step: Extract<ActionStep, { type: 'confirm' }>, message?: string): Promise<boolean>;
  choose?(step: Extract<ActionStep, { type: 'choose-sheet' }>, message?: string): Promise<string | undefined>;
  navigate?(action: Extract<ActionStep, { type: 'navigate' }>['action']): void;
  local?(id: string): Json | undefined; setLocal?(id: string, value: Json): void;
  field?(id: string): LocalField | undefined;
  target?(sourceId: string): string | undefined; notify?(): void; failure?(message: string): void;
}
export interface ActionOutcome { state: AttemptState | 'ignored' | 'superseded'; result?: Json; message?: string }
export interface ActionToastOffer { message: string; label: string; durationMs: number; site?: string; run(): Promise<void> }
interface Attempt { generation: number; fingerprint: string; task: Promise<ActionOutcome> }
interface CallOptions {
  controlKey?: string; visualSite?: string; policy?: DuplicatePolicy; queue?: boolean;
  environment?: Environment; pipelineKeys?: Record<string, string>;
  started?(call: { id: string; service: string; target?: Json; data: Json; timeoutMs: number; response: boolean }): void;
  succeeded?(result: Json): void; failed?(result?: Json): void;
}
const record = (value: Json | undefined): value is Record<string, Json> => value !== null && typeof value === 'object' && !Array.isArray(value);
const canonical = (value: Json): string => JSON.stringify(value, (_key, part) => part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b))) : part);
const bytes = (value: Json) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
const uuid = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => { const value = Math.random() * 16 | 0; return (char === 'x' ? value : (value & 3) | 8).toString(16); });
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const later = (ms: number, fn: () => void) => { const timer = setTimeout(fn, ms); return () => clearTimeout(timer); };
const same = (a: unknown, b: unknown) => canonical(a as Json) === canonical(b as Json);
const baseEnvironment: Environment = { read: () => ({ status: 'unavailable' }) };

export function lowerFormOperation(op: FormFlowOperation, target: Json | undefined, data: Json, upload?: UploadPayload): NormalizedCall {
  const [domain, service] = op.service?.split('.') ?? ['http', op.http!.requestId];
  return { id: op.id, domain, service, target, data, response: op.kind === 'response',
    ...(op.http ? { http: { requestId: op.http.requestId, ...(upload ? { upload } : {}) } } : {}),
    timeoutMs: op.timeoutSeconds * 1000, idempotencyKey: op.idempotencyKey, policy: op.reuse === 'same-input' ? 'reuse' : 'replace' };
}
export class ActionEngine {
  private generations = new Map<string, number>();
  private inFlight = new Map<string, Attempt>();
  private states = new Map<string, AttemptState>();
  private lastSuccess = new Map<string, string>();
  private failureMessages = new Map<string, string>();
  private idempotency = new Map<string, { fingerprint: string; value: string }>();
  private timers = new Map<string, () => void>();
  private abandoned = new Map<string, { generation: number; reject: () => void }>();
  private active = 0;
  private queue: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private pipelineKeys = new Map<string, string>();
  constructor(private host: ActionHost, private store?: GenericOptimisticStore) {}
  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private changed() { for (const fn of this.listeners) fn(); this.host.notify?.(); }
  private capturePipeline(owner: OptimisticOwner, value: unknown, captured?: Record<string, string>) {
    if (Array.isArray(value)) { value.forEach(item => this.capturePipeline(owner, item, captured)); return; }
    if (!value || typeof value !== 'object') return;
    const entry = value as { target?: { type?: string; sourceId?: string } };
    if (entry.target?.type === 'pipeline-item' && entry.target.sourceId) this.pipelineKeys.set(`${owner.visualSite}\0${owner.controlKey}\0${owner.generation}\0${entry.target.sourceId}`, captured?.[entry.target.sourceId] ?? this.host.pipelineKey?.(entry.target.sourceId) ?? entry.target.sourceId);
    for (const child of Object.values(value)) this.capturePipeline(owner, child, captured);
  }
  private pipelineScope(value: unknown): Record<string, string> {
    const found: Record<string, string> = {};
    const walk = (item: unknown) => { if (!item || typeof item !== 'object') return; if (Array.isArray(item)) { item.forEach(walk); return; } const entry = item as { target?: { type?: string; sourceId?: string } }; if (entry.target?.type === 'pipeline-item' && entry.target.sourceId && !Object.hasOwn(found, entry.target.sourceId)) found[entry.target.sourceId] = this.host.pipelineKey?.(entry.target.sourceId) ?? entry.target.sourceId; Object.values(item).forEach(walk); };
    walk(value); return found;
  }
  state(key: string): AttemptState { return this.states.get(key) ?? 'idle'; }
  failure(key: string) { return this.failureMessages.get(key); }
  isSending(key: string) { return this.inFlight.has(key); }
  isPending(site: string) { return this.store?.isPending(site) ?? false; }
  isFailed(site: string) { return this.store?.isFailed(site) ?? false; }
  clear() { for (const cancel of this.timers.values()) cancel(); for (const pending of this.abandoned.values()) pending.reject(); this.abandoned.clear(); this.timers.clear(); this.generations.clear(); this.inFlight.clear(); this.states.clear(); this.lastSuccess.clear(); this.failureMessages.clear(); this.idempotency.clear(); this.queue = []; this.changed(); }
  cancel(key: string) { this.generations.set(key, (this.generations.get(key) ?? 0) + 1); this.abandoned.get(key)?.reject(); this.abandoned.delete(key); this.timers.get(key)?.(); this.timers.delete(key); this.inFlight.delete(key); this.states.set(key, 'idle'); this.failureMessages.delete(key); this.changed(); }
  skip(key: string) { this.cancel(key); this.states.set(key, 'skipped'); this.changed(); }
  rejectUnresolved(key: string, message: string) { this.states.set(key, 'failed'); this.failureMessages.set(key, message); this.changed(); }
  private schedule(key: string, generation: number, run: () => Promise<Json>): Promise<Json> {
    if (this.generations.get(key) !== generation) return Promise.resolve(null);
    if (this.active < 4) { this.active++; return run().finally(() => { this.active--; this.queue.shift()?.(); }); }
    return new Promise((resolve, reject) => this.queue.push(() => { void this.schedule(key, generation, run).then(resolve, reject); }));
  }
  private input(call: NormalizedCall, fingerprint: string, key: string): Json {
    if (!call.idempotencyKey || !record(call.data)) return call.data;
    const old = this.idempotency.get(key);
    const value = old?.fingerprint === fingerprint ? old.value : this.host.uuid?.() ?? uuid();
    this.idempotency.set(key, { fingerprint, value });
    return { ...call.data, [call.idempotencyKey]: value };
  }
  call(call: NormalizedCall, options: CallOptions = {}): Promise<ActionOutcome> {
    const key = options.controlKey ?? call.id, visualSite = options.visualSite ?? key, policy = options.policy ?? call.policy ?? 'ignore';
    const fingerprint = call.fingerprint ?? canonical({ target: call.target ?? null, data: call.data });
    const current = this.inFlight.get(key);
    if (policy === 'ignore' && current) return Promise.resolve({ state: 'ignored' });
    if (policy === 'reuse' && current?.fingerprint === fingerprint && current.generation === this.generations.get(key) && this.states.get(key) === 'running') return current.task;
    if (policy === 'reuse' && this.lastSuccess.get(key) === fingerprint) { this.states.set(key, 'succeeded'); this.failureMessages.delete(key); this.changed(); return Promise.resolve({ state: 'succeeded' }); }
    const generation = (this.generations.get(key) ?? 0) + 1;
    this.generations.set(key, generation);
    this.states.set(key, 'running'); this.failureMessages.delete(key);
    const owner: OptimisticOwner = { visualSite, controlKey: key, generation };
    this.capturePipeline(owner, call.optimistic, options.pipelineKeys);
    if (current) { this.store?.supersede(owner); this.store?.reject(ownerFor(current, key, visualSite)); }
    let resolve!: (outcome: ActionOutcome) => void, reject!: (cause: unknown) => void;
    const task = new Promise<ActionOutcome>((yes, no) => { resolve = yes; reject = no; });
    const attempt: Attempt = { generation, fingerprint, task };
    this.inFlight.set(key, attempt);
    this.changed();
    void this.perform(call, key, owner, fingerprint, options).then(resolve, reject);
    return task;
  }
  private async perform(call: NormalizedCall, key: string, owner: OptimisticOwner, fingerprint: string, options: CallOptions): Promise<ActionOutcome> {
    const settle = (state: 'succeeded' | 'failed', result?: Json, message?: string): ActionOutcome => {
      if (this.inFlight.get(key)?.generation === owner.generation) { this.inFlight.delete(key); this.timers.get(key)?.(); this.timers.delete(key); }
      if (this.generations.get(key) !== owner.generation) { this.store?.reject(owner); return { state: 'superseded' }; }
      this.timers.get(key)?.(); this.timers.delete(key);
      if (state === 'succeeded') {
        this.lastSuccess.set(key, fingerprint); this.idempotency.delete(key);
        this.store?.accepted(owner);
        this.states.set(key, state); options.succeeded?.(result ?? null);
      } else { this.store?.reject(owner); const failure = call.failureMessage?.(result) ?? message ?? call.failureText ?? ''; this.failureMessages.set(key, failure); this.states.set(key, state); options.failed?.(result); }
      this.states.set(key, state); this.changed();
      return { state, result, message };
    };
    if (bytes(call.data) > ACTION_LIMITS.requestBytes) return settle('failed', undefined, 'Request is too large.');
    const data = this.input(call, fingerprint, key);
    if (bytes(data) > ACTION_LIMITS.requestBytes) return settle('failed', undefined, 'Request is too large.');
    const env = options.environment ?? this.host.environment?.() ?? baseEnvironment;
    for (const entry of call.optimistic ?? []) this.commit(entry, owner, env);
    if (call.timeoutMs === undefined) {
      const window = Math.max(15_000, ...(call.optimistic ?? []).map(entry => revertMs(entry) ?? 0));
      this.timers.set(key, (this.host.later ?? later)(window, () => { if (this.inFlight.get(key)?.generation === owner.generation) this.inFlight.delete(key); }));
    }
    const retry = call.retry ?? (call.retrySafe ? { attempts: 1, delayMs: 500 } : undefined);
    const attempts = retry?.attempts ?? 0;
    for (let attempt = 0; attempt <= attempts; attempt++) {
      if (this.generations.get(key) !== owner.generation) return settle('failed');
      const run = async () => {
        if (this.generations.get(key) !== owner.generation) return null;
        const request = call.http && this.host.http ? this.host.http({ id: call.id, requestId: call.http.requestId, params: data, ...(call.http.body !== undefined ? { body: call.http.body } : {}), ...(call.http.upload ? { upload: call.http.upload } : {}), timeoutMs: call.timeoutMs ?? 0, response: call.response })
          : this.host.call({ id: call.id, service: call.http ? call.http.requestId : `${call.domain}.${call.service}`, target: call.target, data, timeoutMs: call.timeoutMs ?? 0, response: call.response });
        if (call.timeoutMs === undefined) return request;
        let cancel: (() => void) | undefined;
        try { return await Promise.race([request, new Promise<never>((_, reject) => { cancel = (this.host.later ?? later)(call.timeoutMs!, () => reject(new ActionError('timeout'))); })]); }
        finally { cancel?.(); }
      };
      let result: Json;
      try {
        if (attempt === 0) options.started?.({ id: call.id, service: call.http ? call.http.requestId : `${call.domain}.${call.service}`, target: call.target, data, timeoutMs: call.timeoutMs ?? 0, response: call.response });
        const cancellation = new Promise<never>((_, reject) => { this.abandoned.set(key, { generation: owner.generation, reject: () => reject(new ActionError('transport')) }); });
        try { result = await Promise.race([options.queue ? this.schedule(key, owner.generation, run) : run(), cancellation]); }
        finally { if (this.abandoned.get(key)?.generation === owner.generation) this.abandoned.delete(key); }
      }
      catch (cause) {
        const kind = cause instanceof ActionError ? cause.kind : 'transport';
        if (retry && (kind === 'not-sent' || (kind === 'transport' || kind === 'timeout') && call.retrySafe) && attempt < attempts) { await (this.host.sleep ?? sleep)(retry.delayMs * (attempt + 1)); continue; }
        return settle('failed', undefined, call.failureText);
      }
      if (this.generations.get(key) !== owner.generation) return settle('failed');
      if (bytes(result) > ACTION_LIMITS.responseBytes) return settle('failed', undefined, call.failureText);
      if (call.ok === false || call.accept?.(result) === false) return settle('failed', result, call.failureText);
      return settle('succeeded', result);
    }
    return settle('failed');
  }
  private commit(entry: NonNullable<CallService['optimistic']>[number], owner: OptimisticOwner, env: Environment) {
    const evaluated = (operand: Parameters<typeof evaluateOperand>[0]) => { const found = evaluateOperand(operand, env); return found.status === 'value' ? found.value : undefined; };
    if ('sourceId' in entry) {
      const entity = this.host.target?.(entry.sourceId); if (!entity) return;
      const live = this.host.liveEnvironment?.().read(entry.sourceId, ['state']);
      this.store?.commit({ target: { type: 'entity', id: entity, path: ['state'] }, owner, value: entry.value, revertMs: revertMs(entry), clearOn: 'liveChange', failsOnTimeout: entry.failsOnTimeout, holdMs: 1000 }, live?.status === 'value' ? live.value : undefined);
      return;
    }
    if (entry.target.type === 'ha-entity' && 'value' in entry && 'revertMs' in entry && typeof entry.revertMs === 'number') {
      const entity = this.host.target?.(entry.target.sourceId), value = localOperand(entry.value) ? evaluated(entry.value) : undefined; if (!entity || value === undefined) return;
      const live = this.host.liveEnvironment?.().read(entry.target.sourceId, entry.target.path);
      this.store?.commit({ target: { type: 'entity', id: entity, path: entry.target.path }, owner, value, revertMs: revertMs(entry), clearOn: 'clearOn' in entry ? entry.clearOn ?? 'liveChange' : 'liveChange', failsOnTimeout: 'failsOnTimeout' in entry ? entry.failsOnTimeout : undefined }, live?.status === 'value' ? live.value : undefined);
    } else if (entry.target.type === 'local-state' && 'value' in entry) {
      const val = localScalar(entry.value) ? entry.value.value : evaluated(entry.value as Parameters<typeof evaluateOperand>[0]);
      if (val !== undefined) this.store?.commit({ target: { type: 'local', id: entry.target.stateId }, owner, value: val }, this.host['local']?.(entry.target.stateId));
    } else if (entry.target.type === 'pipeline-item' && 'op' in entry) {
      const key = evaluated(entry.target.key.value); if (typeof key !== 'string' && typeof key !== 'number') return;
      const target: OptimisticTarget = { type: 'pipeline', sourceId: this.pipelineKeys.get(`${owner.visualSite}\0${owner.controlKey}\0${owner.generation}\0${entry.target.sourceId}`) ?? this.host.pipelineKey?.(entry.target.sourceId) ?? entry.target.sourceId, field: entry.target.key.field, key };
      const common = { target, owner, revertMs: revertMs(entry), clearOn: entry.clearOn ?? 'liveChange' as const, failsOnTimeout: entry.failsOnTimeout };
      if (entry.op === 'remove') this.store?.commit({ ...common, op: 'remove', value: null }, undefined);
      if (entry.op === 'insert') { const value = evaluated(entry.item); if (value !== undefined) this.store?.commit({ ...common, op: 'insert', at: entry.at, value }, undefined); }
      if (entry.op === 'patch') { const fields: Record<string, Json> = {}; for (const [name, operand] of Object.entries(entry.fields)) { const val = evaluated(operand); if (val !== undefined) fields[name] = val; } this.store?.commit({ ...common, op: 'patch', value: fields }, undefined); }
    }
  }
  async http(action: HttpRequestRef & { body?: import('./expression').FormFlowOperand; refresh?: string[] }, options: { controlKey?: string; visualSite?: string; response?: boolean; id?: string } = {}): Promise<ActionOutcome> {
    const environment = this.host.environment?.() ?? baseEnvironment;
    const evaluate = (operand: import('./expression').FormFlowOperand) => { const value = evaluateOperand(operand, environment); return value.status === 'value' ? value.value : undefined; };
    const params: Record<string, Json> = {};
    for (const [key, operand] of Object.entries(action.params)) { const value = evaluate(operand); if (value !== undefined) params[key] = value; }
    const body = action.body ? evaluate(action.body) : undefined;
    const id = options.id ?? action.requestId;
    const outcome = await this.call({ id, domain: 'http', service: action.requestId, http: { requestId: action.requestId, ...(body !== undefined ? { body } : {}) }, data: params, response: options.response ?? false, timeoutMs: 30_000 }, { controlKey: options.controlKey, visualSite: options.visualSite });
    if (outcome.state === 'succeeded') for (const sourceId of action.refresh ?? []) await this.host.refresh?.({ sourceId });
    return outcome;
  }
  async sequence(sequence: SequenceAction, options: { controlKey?: string; visualSite?: string; toast?(offer: ActionToastOffer): void; results?: Record<string, Json>; states?: Record<string, 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped'>; environment?: Environment; pipelineKeys?: Record<string, string> } = {}): Promise<ActionOutcome> {
    const key = options.controlKey ?? 'sequence', visualSite = options.visualSite ?? key;
    if (this.isSending(key)) return { state: 'ignored' };
    const generation = (this.generations.get(key) ?? 0) + 1; this.generations.set(key, generation); this.states.set(key, 'running');
    const revision = this.host.revision?.(), results: Record<string, Json> = { ...options.results }, states: Record<string, 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped'> = { ...options.states };
    const captured = options.environment ?? this.host.environment?.() ?? baseEnvironment, capturedLive = this.host.liveEnvironment?.() ?? baseEnvironment;
    const pipelineKeys = options.pipelineKeys ?? this.pipelineScope(sequence.steps);
    const environment = (live = false): Environment => ({ ...(live ? capturedLive : captured), action: { results, states } });
    const evaluate = (operand: Parameters<typeof evaluateOperand>[0], live = false) => { const result = evaluateOperand(operand, environment(live)); return result.status === 'value' ? result.value : undefined; };
    const predicate = (condition: Parameters<typeof evaluatePredicate>[0] | undefined) => condition === undefined || evaluatePredicate(condition, environment()) === 'yes';
    const text = (operand: Parameters<typeof evaluateOperand>[0] | undefined, fallback = '') => { const val = operand ? evaluate(operand) : undefined; return typeof val === 'string' ? val : fallback; };
    const stepOwner = (): OptimisticOwner => ({ visualSite, controlKey: key, generation });
    const shown: OptimisticOwner[] = [];
    const owners = [stepOwner()];
    this.capturePipeline(stepOwner(), sequence.steps, pipelineKeys);
    const tracked = (steps: readonly ActionStep[], path = '', depth = 0) => steps.forEach((step, index) => {
      const id = step.id ?? `${depth}:${index}`, control = `${key}/${id}`;
      if (step.type === 'call-service' || step.type === 'http-request') { const owner = { visualSite, controlKey: control, generation: (this.generations.get(control) ?? 0) + 1 }; owners.push(owner); this.capturePipeline(owner, step, pipelineKeys); }
      if (step.type === 'call-service') { if (step.onSuccess) tracked(step.onSuccess, path, depth + 1); if (step.onError) tracked(step.onError.steps, path, depth + 1); }
      if (step.type === 'choose-sheet') for (const option of step.options) if (option.steps) tracked(option.steps, path, depth + 1);
    });
    tracked(sequence.steps);
    if (sequence.undo && 'action' in sequence.undo) this.store?.retain(owners);
    const prompt = async (step: Extract<ActionStep, { type: 'confirm' }>, message?: string) => {
      const viewer = environment().viewer?.userId;
      if (viewer !== undefined && step.exemptUserIds?.includes(viewer)) return true;
      const answer = await this.host.confirm?.(step, message);
      if (answer === false || answer === undefined) return false;
      return this.host.revision?.() === revision ? true : 'superseded';
    };
    let status: ActionOutcome = { state: 'succeeded' };
    const run = async (steps: readonly ActionStep[], depth = 0): Promise<ActionOutcome> => {
      for (const [index, step] of steps.entries()) {
        const id = step.id ?? `${depth}:${index}`;
        if (!predicate(step.when)) { states[id] = 'skipped'; continue; }
        if (step.type === 'sequence') return fail(step);
        if (step.type === 'player') { const outcome = await this.host.player?.(step.sourceId, step.command) ?? { state: 'succeeded' as const }; states[id] = outcome.state === 'ignored' ? 'skipped' : outcome.state === 'succeeded' ? 'succeeded' : 'failed'; if (outcome.state === 'failed' || outcome.state === 'cancelled') return outcome; continue; }
        if (step.type === 'http-request') {
          states[id] = 'running';
          if (step.confirmation?.type === 'additional' && asksFirst(step.confirmation.when, environment())) {
            const confirmation = step.confirmation;
            const answer = await prompt({ ...confirmation, type: 'confirm', id, message: confirmation.message ? { type: 'literal', value: confirmation.message } : undefined }, confirmation.message);
            if (answer === false) { states[id] = 'skipped'; return { state: 'cancelled' }; }
            if (answer === 'superseded') return { state: 'superseded' };
          }
          const params: Record<string, Json> = {};
          for (const [name, operand] of Object.entries(step.params)) { const val = evaluate(operand); if (val !== undefined) params[name] = val; }
          const body = step.body ? evaluate(step.body) : undefined;
          const child = `${key}/${id}`; const owner = { visualSite, controlKey: child, generation: (this.generations.get(child) ?? 0) + 1 }; owners.push(owner); if (sequence.undo && 'action' in sequence.undo) this.store?.retain([owner]);
          const outcome = await this.call({ id, domain: 'http', service: step.requestId, http: { requestId: step.requestId, ...(body !== undefined ? { body } : {}) }, data: params, response: step.id !== undefined, timeoutMs: 30_000 }, { controlKey: child, visualSite, policy: 'replace', environment: captured, pipelineKeys });
          if (outcome.state !== 'succeeded') return fail(step);
          if (outcome.result !== undefined) results[id] = outcome.result;
          for (const sourceId of step.refresh ?? []) await this.host.refresh?.({ sourceId });
          states[id] = 'succeeded';
        } else if (step.type === 'call-service') {
          states[id] = 'running';
          if (step.confirmation?.type === 'additional' && asksFirst(step.confirmation.when, environment())) {
            const confirmation = step.confirmation;
            const answer = await prompt({ ...confirmation, type: 'confirm', id, message: confirmation.message ? { type: 'literal', value: confirmation.message } : undefined }, confirmation.message);
            if (answer === false) { states[id] = 'skipped'; return { state: 'cancelled' }; }
            if (answer === 'superseded') return { state: 'superseded' };
          }
          const data: Json | undefined = step.data ? evaluate(step.data) : {};
          const target: Record<string, Json> = {};
          for (const [name, operand] of Object.entries(step.target ?? {})) { const val = operand && evaluate(operand); if (val !== undefined) target[name] = val; else if (operand) return fail(step); }
          if (!record(data)) return fail(step);
          const call: NormalizedCall = { id, domain: step.domain, service: step.service, data, ...(Object.keys(target).length ? { target } : {}), response: step.returnResponse === true, timeoutMs: (step.timeoutSeconds ?? (step.returnResponse ? 15 : 10)) * 1000, optimistic: step.optimistic, retry: step.retry, retrySafe: step.retrySafe, idempotencyKey: step.idempotencyKey, failureText: text(step.failureText), accept: response => {
            if (step.returnResponse && (step.failWhen || step.okWhen)) {
              results[id] = response;
              const condition = (entry: Parameters<typeof evaluatePredicate>[0]) => evaluatePredicate(entry, environment());
              if (step.failWhen && condition(step.failWhen) === 'yes' || step.okWhen && condition(step.okWhen) !== 'yes') return false;
            }
            return true;
          } };
          const child = `${key}/${id}`; const owner = { visualSite, controlKey: child, generation: (this.generations.get(child) ?? 0) + 1 }; owners.push(owner); if (sequence.undo && 'action' in sequence.undo) this.store?.retain([owner]);
          const outcome = await this.call(call, { controlKey: child, visualSite, policy: 'replace', environment: captured, pipelineKeys });
          if (outcome.result !== undefined) results[id] = outcome.result;
          if (outcome.state === 'failed' && step.onError) {
            states[id] = 'failed';
            const error = await run(step.onError.steps, depth + 1);
            if (error.state !== 'succeeded') return error;
            if (step.onError.then === 'halt') return fail(step);
            continue;
          }
          if (outcome.state !== 'succeeded') return fail(step);
          states[id] = 'succeeded';
          for (const assignment of step.assign ?? []) if (predicate(assignment.when)) { const val = evaluate(assignment.value); if (val !== undefined) this.host.setLocal?.(assignment.stateId, val); }
          if (step.onSuccess) { const next = await run(step.onSuccess, depth + 1); if (next.state !== 'succeeded') return next; }
        } else if (step.type === 'set-local') {
          const value = localScalar(step.value) ? step.value.value : evaluate(step.value);
          if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return fail(step);
          const field = this.host.field?.(step.stateId);
          const local = { type: typeof value, value } as import('./shell').LocalValue;
          if (field && !acceptsLocalValue(field, local)) return fail(step);
          const before = this.host['local']?.(step.stateId);
          this.host.setLocal?.(step.stateId, value);
          if (sequence.undo && 'rollback' in sequence.undo && (typeof before === 'string' || typeof before === 'number' || typeof before === 'boolean')) this.store?.snapshot(stepOwner(), step.stateId, { type: typeof before, value: before } as import('./shell').LocalValue, local);
          states[id] = 'succeeded';
        } else if (step.type === 'show') {
          for (const entry of step.optimistic) if ('target' in entry && entry.target.type !== 'ha-entity') this.commit(entry, stepOwner(), environment());
          shown.push(stepOwner());
          states[id] = 'succeeded';
        } else if (step.type === 'capture') {
          const fields: Record<string, Json> = {};
          for (const [name, operand] of Object.entries(step.value.fields)) fields[name] = evaluate(operand, true) ?? null;
          results[id] = fields; states[id] = 'succeeded';
        } else if (step.type === 'refresh') {
          let cancel: (() => void) | undefined;
          try { await Promise.race([this.host.refresh?.(step.target) ?? Promise.resolve(), new Promise<never>((_, reject) => { cancel = (this.host.later ?? later)((step.timeoutSeconds ?? 10) * 1000, () => reject(new ActionError('timeout'))); })]); }
          catch { if (step.required) return fail(step); }
          finally { cancel?.(); }
          states[id] = 'succeeded';
        } else if (step.type === 'navigate') { this.host.navigate?.(step.action); states[id] = 'succeeded'; }
        else if (step.type === 'confirm' || step.type === 'choose-sheet') {
          const message = text(step.message);
          const answer = step.type === 'confirm' ? await prompt(step, message) : await this.host.choose?.(step, message);
          if (answer === undefined || answer === false) return { state: 'cancelled' };
          if (answer === 'superseded') return { state: 'superseded' };
          if (this.host.revision?.() !== revision) return { state: 'superseded' };
          if (step.type === 'choose-sheet' && typeof answer === 'string') {
            results[id] = { value: answer }; states[id] = 'succeeded';
            const option = step.options.find(option => option.id === answer);
            if (option?.steps) { const next = await run(option.steps, depth + 1); if (next.state !== 'succeeded') return next; }
          } else states[id] = 'succeeded';
        }
      }
      return { state: 'succeeded' };
    };
    const fail = (step?: ActionStep): ActionOutcome => {
      if (step?.id) states[step.id] = 'failed';
      return { state: 'failed', message: step?.type === 'call-service' ? text(step.failureText, text(sequence.failureText, "Couldn't complete the action.")) : text(sequence.failureText, "Couldn't complete the action.") };
    };
    const inFlight = this.inFlight.get(key);
    const marker = { generation, fingerprint: '', task: Promise.resolve({ state: 'running' as const }) };
    if (!inFlight) this.inFlight.set(key, marker);
    try { status = await run(sequence.steps); }
    finally { if (this.inFlight.get(key) === marker) this.inFlight.delete(key); this.states.set(key, status.state === 'superseded' || status.state === 'ignored' ? 'idle' : status.state); this.changed(); }
    if (status.state === 'succeeded') for (const owner of shown) this.store?.accepted(owner);
    if (status.state === 'failed' || status.state === 'cancelled') {
      this.store?.releaseGroup(owners);
      for (const owner of shown) if (status.state === 'failed') this.store?.reject(owner); else this.store?.rollback(owner);
    }
    if (status.state === 'failed') this.host.failure?.(status.message ?? "Couldn't complete the action.");
    if (status.state === 'succeeded' && sequence.undo) {
      const spec = sequence.undo, message = text(spec.message);
      const resolvable = (steps: readonly ActionStep[]): boolean => steps.every(step => {
        if (step.type === 'call-service') return (!step.data || evaluate(step.data) !== undefined) && Object.values(step.target ?? {}).every(operand => !operand || evaluate(operand) !== undefined) && (!step.onSuccess || resolvable(step.onSuccess)) && (!step.onError || resolvable(step.onError.steps));
        if (step.type === 'http-request') return Object.values(step.params).every(operand => evaluate(operand) !== undefined) && (!step.body || evaluate(step.body) !== undefined);
        if (step.type === 'set-local') return localScalar(step.value) || evaluate(step.value) !== undefined;
        return true;
      });
      if (message && message.length <= 80 && (!('action' in spec) || resolvable(spec.action.steps))) {
        if ('action' in spec) (this.host.later ?? later)((spec.durationMs ?? ACTION_LIMITS.undoMs.fallback) + 30_000, () => this.store?.releaseGroup(owners));
        options.toast?.({ message, label: spec.label ?? 'Undo', durationMs: spec.durationMs ?? ACTION_LIMITS.undoMs.fallback, site: visualSite, run: async () => {
        if ('rollback' in spec) this.store?.rollback({ visualSite, controlKey: key, generation });
        else {
          this.store?.beginUndo(owners);
          const undo = await this.sequence({ type: 'sequence', steps: spec.action.steps }, { controlKey: `${key}#undo`, visualSite, results, states, environment: captured, pipelineKeys });
          this.store?.endUndo(owners, undo.state === 'succeeded');
          if (undo.state === 'failed' || undo.state === 'cancelled') this.host.failure?.("Couldn't undo.");
        }
        } });
      } else this.store?.releaseGroup(owners);
    } else if (status.state === 'succeeded') this.store?.releaseGroup(owners);
    return status;
  }
}
function ownerFor(attempt: Attempt, key: string, visualSite: string): OptimisticOwner { return { visualSite, controlKey: key, generation: attempt.generation }; }
export const undoAction = (spec: UndoSpec) => 'action' in spec ? spec.action : undefined;
