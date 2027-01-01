import type { Json } from '../types';
import { evaluateOperand, evaluatePredicate, unavailable, type Environment } from './evaluator';
import type { FormFlow, FormFlowAction, FormFlowCamera, FormFlowDraftKey, FormFlowField, FormFlowOperation } from './form-flow';
import type { FormFlowOperand, FormFlowPredicate } from './expression';

export class FlowCallError extends Error {
  constructor(readonly reason: 'timeout' | 'transport') {
    super(reason);
    this.name = 'FlowCallError';
  }
}

export interface FlowHost {
  call(op: { id: string; service: string; target?: Json; data: Json; timeoutMs: number; response: boolean }): Promise<Json>;
  http?(op: { id: string; requestId: string; params: Json; body?: Json; upload?: true; timeoutMs: number; response: boolean }): Promise<Json>;
  now(): Date;
  timeZone: string;
  uuid(): string;
  refresh(target: { providerId?: string; sourceId?: string }): Promise<void>;
}

export type FlowOperationState = 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped';
export interface FlowStatus { text: string; severity: 'info' | 'warning' | 'error' }
export interface FlowCallSnapshot { id: string; service: string; target?: Json; data: Json }
export interface FlowSnapshot {
  step: string;
  draft: Record<string, Json>;
  touched: string[];
  ops: Record<string, FlowOperationState>;
  calls: FlowCallSnapshot[];
  status: FlowStatus | null;
  error: string | null;
  busy: boolean;
  canSubmit: boolean;
  visibleFields: string[];
  done: boolean;
}
export type ExitDecision =
  | { action: 'close' }
  | { action: 'confirm'; title: string; message: string; confirmLabel: string }
  | { action: 'confirm'; reason: 'discard' };

export interface FlowSession {
  snapshot(): FlowSnapshot;
  set(key: string, value: Json): void;
  clear(key: string): void;
  press(target: 'primary' | 'secondary' | string): Promise<void>;
  detect(value: string): Promise<void>;
  capture(dataUrl: string): Promise<void>;
  canGoBack(): boolean;
  presetSelected(fieldId: string, presetIndex: number): boolean;
  exit(options?: { confirmed?: boolean }): ExitDecision;
  close(): void;
  subscribe(fn: () => void): () => void;
}
const flowEvaluators = new WeakMap<FlowSession, {
  operand(value: FormFlowOperand): Json | undefined;
  predicate(value: FormFlowPredicate): boolean;
}>();
/** Evaluates preview copy against the session state without exposing the mutable engine. */
export const evaluateFlowOperand = (session: FlowSession, value: FormFlowOperand) =>
  flowEvaluators.get(session)?.operand(value);
export const evaluateFlowPredicate = (session: FlowSession, value: FormFlowPredicate) =>
  flowEvaluators.get(session)?.predicate(value) ?? false;

const isRecord = (value: Json | undefined): value is { [key: string]: Json } =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (record: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(record, key);
const present = (value: Json | undefined) => value !== undefined && !(typeof value === 'string' && !value.length)
  && value !== null && !(Array.isArray(value) && value.length === 0) && !(isRecord(value) && Object.keys(value).length === 0);
const canonical = (value: Json): string => {
  const sort = (item: Json): Json => Array.isArray(item) ? item.map(sort)
    : item !== null && typeof item === 'object'
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, sort(item[key])]))
      : item;
  return JSON.stringify(sort(value));
};
const byteLength = (value: Json) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

function addCalendarMonths(date: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return '';
  const year = Number(match[1]), month = Number(match[2]) - 1, day = Number(match[3]);
  const total = month + months;
  const targetYear = year + Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return `${targetYear.toString().padStart(4, '0')}-${(targetMonth + 1).toString().padStart(2, '0')}-${Math.min(day, last).toString().padStart(2, '0')}`;
}
function clockToday(host: FlowHost): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: host.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(host.now());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function addDays(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

export function createFlowSession(flow: FormFlow, base: Environment | (() => Environment), host: FlowHost): FlowSession {
  const listeners = new Set<() => void>();
  const drafts = new Map(flow.draft.map(draft => [draft.key, draft]));
  const operations = new Map((flow.operations ?? []).map(operation => [operation.id, operation]));
  const draft: Record<string, Json> = {};
  const touched = new Set<string>();
  const states: Record<string, FlowOperationState> = {};
  const results: Record<string, Json> = {};
  const generations: Record<string, number> = {};
  const lastSuccess: Record<string, string> = {};
  const failureMessages: Record<string, string> = {};
  const inFlight: Record<string, { fingerprint: string; promise: Promise<void>; generation: number }> = {};
  const abandoned = new Map<string, { generation: number; reject: () => void }>();
  const idempotency = new Map<string, { fingerprint: string; value: string }>();
  const uuidNumbers = new Map<string, number>();
  const pendingCalls: FlowCallSnapshot[] = [];
  const history: number[] = [];
  const visitedSteps = new Set<number>([0]);
  let stepIndex = 0;
  let status: FlowStatus | null = null;
  let error: string | null = null;
  let done = false;
  let closed = false;
  let lastDetectedAt = -Number.POSITIVE_INFINITY;

  const operationState = (): Record<string, FlowOperationState> =>
    Object.fromEntries((flow.operations ?? []).map(operation => [operation.id, states[operation.id] ?? 'idle']));
  (flow.operations ?? []).forEach(operation => {
    states[operation.id] = 'idle';
    generations[operation.id] = 0;
  });
  const changed = () => { listeners.forEach(listener => listener()); };

  const environment = (input?: Json, current?: { id: string; response: Json }, draftValues = draft): Environment => {
    const source = typeof base === 'function' ? base() : base;
    const ops = operationState();
    if (current) ops[current.id] = 'succeeded';
    return {
      ...source,
      flow: {
        draft: draftValues, touched, results: current ? { ...results, [current.id]: current.response } : results,
        ops, step: stepIndex, stepCount: flow.steps.length, input,
        stepId: flow.steps[stepIndex].id,
      },
    };
  };
  const evaluate = (operand: FormFlowOperand, input?: Json, current?: { id: string; response: Json }): Json | undefined => {
    const result = evaluateOperand(operand, environment(input, current));
    return result.status === 'value' ? result.value : undefined;
  };
  const condition = (predicate: FormFlowPredicate | undefined, current?: { id: string; response: Json }, input?: Json): boolean =>
    predicate === undefined || evaluatePredicate(predicate, environment(input, current)) === 'yes';
  const text = (operand: FormFlowOperand, current?: { id: string; response: Json }) => {
    const found = evaluate(operand, undefined, current);
    return found === null || found === undefined ? '' : typeof found === 'string' ? found : String(found);
  };

  const coerceDraft = (definition: FormFlowDraftKey, value: Json | undefined): Json | undefined => {
    if (value === undefined) return undefined;
    if (definition.kind === 'text' && typeof value === 'string')
      return definition.maxLength === undefined || value.length <= definition.maxLength ? value : undefined;
    if (definition.kind === 'boolean' && typeof value === 'boolean') return value;
    if (definition.kind === 'number' && typeof value === 'number' && Number.isFinite(value)) {
      if (!definition.bounds || value >= definition.bounds.min && value <= definition.bounds.max) return value;
      return undefined;
    }
    if (definition.kind === 'date' && typeof value === 'string' && (/^\d{4}-\d{2}-\d{2}$/.test(value) || value === '')) return value;
    if (definition.kind === 'choice' && typeof value === 'string' && definition.options?.some(option => option.value === value)) return value;
    return undefined;
  };
  const assignDraft = (key: string, value: Json, byUser: boolean) => {
    const definition = drafts.get(key);
    const coerced = definition ? coerceDraft(definition, value) : undefined;
    if (coerced === undefined) return false;
    draft[key] = coerced;
    if (byUser) touched.add(key);
    return true;
  };
  const clearDraft = (key: string, byUser: boolean) => {
    delete draft[key];
    if (byUser) touched.delete(key);
  };
  const setValue = (action: Extract<FormFlowAction, { type: 'set' }>, byUser: boolean) => {
    if (action.value.type === 'clear') clearDraft(action.key, byUser);
    else if (action.value.type === 'operand') {
      const evaluated = evaluate(action.value.value);
      if (evaluated !== undefined) assignDraft(action.key, evaluated, byUser);
    } else {
      const today = clockToday(host);
      const date = action.value.add && 'days' in action.value.add ? addDays(today, action.value.add.days)
        : action.value.add && 'months' in action.value.add ? addCalendarMonths(today, action.value.add.months) : today;
      assignDraft(action.key, date, byUser);
    }
    status = null; error = null; changed();
  };

  const active: { id: string; generation: number; run(): Promise<void>; resolve(): void }[] = [];
  const queue: { id: string; generation: number; run(): Promise<void>; resolve(): void }[] = [];
  const pump = () => {
    while (active.length < 4 && queue.length) {
      const job = queue.shift()!;
      if (job.generation !== generations[job.id] || states[job.id] !== 'running') { job.resolve(); continue; }
      active.push(job);
      void job.run().finally(() => {
        const at = active.indexOf(job);
        if (at >= 0) active.splice(at, 1);
        job.resolve();
        pump();
      });
    }
  };
  const enqueue = (job: Omit<typeof queue[number], 'resolve'>) => new Promise<void>(resolve => {
    queue.push({ ...job, resolve });
    pump();
  });
  const abandon = (id: string) => {
    const running = abandoned.get(id);
    if (running) {
      abandoned.delete(id);
      running.reject();
    }
  };
  const close = () => {
    if (closed) return;
    for (const operation of flow.operations ?? []) {
      if (states[operation.id] !== 'running') continue;
      abandon(operation.id);
      generations[operation.id] += 1;
      states[operation.id] = 'idle';
      delete inFlight[operation.id];
      delete failureMessages[operation.id];
    }
    closed = true;
    changed();
  };

  const valueAtPath = (value: Json | undefined, path: readonly string[]): Json | undefined => {
    let found = value;
    for (const segment of path) {
      if (!isRecord(found) || !own(found, segment)) return undefined;
      found = found[segment];
    }
    return found;
  };
  const operationInput = (operation: FormFlowOperation, input?: Json): { target?: Json; data: Json; fingerprint: string } | Error => {
    const target = operation.target ? evaluate(operation.target, input) : undefined;
    if (operation.target && (!isRecord(target) && !Array.isArray(target))) return new Error('operation target');
    const data: Record<string, Json> = {};
    for (const entry of operation.data) {
      if ('when' in entry && entry.when && !condition(entry.when, undefined, input)) continue;
      if ('key' in entry) {
        const found = evaluate(entry.value, input);
        if (found !== undefined) data[entry.key] = found;
      } else {
        const baseValue = states[entry.from.operation] === 'succeeded'
          ? valueAtPath(results[entry.from.operation], entry.from.path) : undefined;
        if (!isRecord(baseValue)) continue;
        for (const key of entry.pick) if (own(baseValue, key) && present(baseValue[key])) data[key] = baseValue[key];
      }
    }
    const responseData: Json = data;
    const ordered: Json = target === undefined ? { data: responseData } : { target, data: responseData };
    return { ...(target === undefined ? {} : { target }), data: responseData, fingerprint: canonical(ordered) };
  };
  const withIdempotency = (operation: FormFlowOperation, input: { target?: Json; data: Json; fingerprint: string }) => {
    if (!operation.idempotencyKey) return input;
    const previous = idempotency.get(operation.id);
    const value = previous?.fingerprint === input.fingerprint ? previous.value : host.uuid();
    idempotency.set(operation.id, { fingerprint: input.fingerprint, value });
    const data = isRecord(input.data) ? { ...input.data, [operation.idempotencyKey]: value } : input.data;
    return { ...input, data };
  };
  const failed = (operation: FormFlowOperation, generation: number, response?: Json, cause?: unknown) => {
    if (generation !== generations[operation.id]) return;
    states[operation.id] = 'failed';
    const message = text(operation.failureText, response === undefined ? undefined : { id: operation.id, response });
    failureMessages[operation.id] = message;
    if (message) {
      error = message;
      status = { text: message, severity: 'error' };
    }
    if (cause) console.warn(`Form flow operation ${operation.id} failed:`, cause instanceof Error ? cause.message : cause);
    changed();
  };

  const startOperation = (id: string, input?: Json, sameInput = false, clearStatus = true): Promise<void> => {
    const operation = operations.get(id);
    if (!operation) return Promise.resolve();
    if (operation.when && !condition(operation.when)) {
      abandon(id);
      generations[id] = (generations[id] ?? 0) + 1;
      states[id] = 'skipped';
      delete inFlight[id];
      delete failureMessages[id];
      changed();
      return Promise.resolve();
    }
    if (clearStatus) { status = null; error = null; }
    delete failureMessages[id];
    const evaluated = operationInput(operation, input);
    if (evaluated instanceof Error) {
      const generation = ++generations[id];
      states[id] = 'running';
      failed(operation, generation);
      return Promise.resolve();
    }
    const reusesInput = sameInput || operation.reuse === 'same-input';
    const existing = inFlight[id];
    if (reusesInput && existing?.fingerprint === evaluated.fingerprint) return existing.promise;
    if (reusesInput && lastSuccess[id] === evaluated.fingerprint) {
      states[id] = 'succeeded';
      changed();
      return Promise.resolve();
    }
    abandon(id);
    const generation = ++generations[id];
    states[id] = 'running';
    const callInput = withIdempotency(operation, evaluated);
    changed();
    const work = enqueue({
      id, generation, run: async () => {
        if (generation !== generations[id]) return;
        const data = callInput.data;
        if (byteLength(data) > 2 * 1024 * 1024) { failed(operation, generation, undefined, new Error('data-too-big')); return; }
        const timed = async () => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            let rejectAbandoned!: () => void;
            const cancellation = new Promise<never>((_resolve, reject) => {
              rejectAbandoned = () => reject(new FlowCallError('transport'));
              abandoned.set(id, { generation, reject: rejectAbandoned });
            });
            return await Promise.race([
              operation.http && host.http ? host.http({ id: operation.id, requestId: operation.http.requestId, params: data,
                ...(operation.http.body ? { body: evaluate(operation.http.body, input) } : {}), ...(operation.http.upload ? { upload: true } : {}),
                timeoutMs: operation.timeoutSeconds * 1000, response: operation.kind === 'response' }) : host.call({
                id: operation.id,
                service: operation.service ?? operation.http!.requestId, ...(callInput.target === undefined ? {} : { target: callInput.target }),
                data, timeoutMs: operation.timeoutSeconds * 1000, response: operation.kind === 'response',
              }),
              new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => reject(new FlowCallError('timeout')), operation.timeoutSeconds * 1000);
                (timer as unknown as { unref?: () => void }).unref?.();
              }),
              cancellation,
            ]);
          } finally {
            if (timer !== undefined) clearTimeout(timer);
            if (abandoned.get(id)?.generation === generation) abandoned.delete(id);
          }
        };
        pendingCalls.push({ id, service: operation.service ?? operation.http!.requestId, ...(callInput.target === undefined ? {} : { target: callInput.target }), data });
        changed();
        let response: Json;
        try { response = await timed(); }
        catch (cause) { failed(operation, generation, undefined, cause); return; }
        if (generation !== generations[id]) return;
        const bytes = byteLength(response);
        if (bytes > 256 * 1024) { failed(operation, generation, undefined, new Error('response-too-big')); return; }
        const current = { id, response };
        if (operation.failWhen && condition(operation.failWhen, current)) { failed(operation, generation, response); return; }
        results[id] = response;
        states[id] = 'succeeded';
        lastSuccess[id] = evaluated.fingerprint;
        for (const assignment of operation.assign ?? []) {
          if (generation !== generations[id]) return;
          if (assignment.when && !condition(assignment.when, current)) continue;
          if (assignment.policy === 'untouched' && touched.has(assignment.key)) continue;
          const value = evaluate(assignment.value, input, current);
          if (value !== undefined) assignDraft(assignment.key, value, false);
        }
        const matched = (operation.status ?? []).find(entry => !entry.when || condition(entry.when, current));
        if (matched) status = { text: text(matched.text, current), severity: matched.severity };
        changed();
        for (const next of operation.then ?? []) void startOperation(next, input, false, false);
      },
    });
    const promise = work.then(() => {
      if (inFlight[id]?.promise === promise) delete inFlight[id];
    });
    inFlight[id] = { fingerprint: evaluated.fingerprint, promise, generation };
    return promise;
  };

  const enterStep = async (index: number) => {
    stepIndex = index;
    visitedSteps.add(index);
    status = null; error = null;
    const step = flow.steps[stepIndex];
    changed();
    await runActions(step.onEnter ?? [], false);
  };
  const runActions = async (actions: readonly FormFlowAction[], byUser: boolean, input?: Json): Promise<void> => {
    for (const action of actions) {
      if (closed) return;
      switch (action.type) {
        case 'set': setValue(action, byUser); break;
        case 'run': {
          const operation = operations.get(action.operation);
          const running = startOperation(action.operation, input);
          if (operation?.mode === 'blocking') await running;
          break;
        }
        case 'cancel': {
          abandon(action.operation);
          generations[action.operation] = (generations[action.operation] ?? 0) + 1;
          states[action.operation] = 'idle';
          delete inFlight[action.operation];
          delete failureMessages[action.operation];
          changed();
          break;
        }
        case 'next':
          if (stepIndex < flow.steps.length - 1) { history.push(stepIndex); await enterStep(stepIndex + 1); }
          break;
        case 'goto': {
          const target = flow.steps.findIndex(step => step.id === action.step);
          if (target >= 0) { history.push(stepIndex); await enterStep(target); }
          break;
        }
        case 'back':
          if (history.length) await enterStep(history.pop()!);
          break;
        case 'submit': await submit(); break;
      }
    }
  };

  const blockingBusy = () => (flow.operations ?? []).some(operation => operation.mode === 'blocking' && states[operation.id] === 'running');
  const requiredPresent = (value: Json | undefined) => present(value)
    && (typeof value !== 'string' || value.trim().length > 0);
  const missingRequired = () => {
    for (let index = 0; index < flow.steps.length; index++) {
      if (!visitedSteps.has(index)) continue;
      for (const group of flow.steps[index].groups) {
        if (group.visibleWhen && !condition(group.visibleWhen)) continue;
        for (const field of group.fields)
          if (field.required && field.key && (!field.visibleWhen || condition(field.visibleWhen))
            && !requiredPresent(draft[field.key])) return field;
      }
    }
    return undefined;
  };
  const blockedOperation = () => (flow.operations ?? []).find(operation => operation.blocksSubmit
    && states[operation.id] === 'failed');
  const requiresSatisfied = () => {
    if (!flow.submit.requires) return true;
    const values = Object.fromEntries(Object.entries(draft).filter((entry): entry is [string, Json] =>
      typeof entry[1] !== 'string' || entry[1].trim().length > 0));
    return evaluatePredicate(flow.submit.requires, environment(undefined, undefined, values)) === 'yes';
  };
  const submitReady = () => !blockingBusy() && !blockedOperation();

  const submit = async () => {
    if (flow.submit.requires && !requiresSatisfied()) {
      error = flow.submit.requiresText ? text(flow.submit.requiresText) : '';
      status = error ? { text: error, severity: 'error' } : null;
      changed();
      return;
    }
    const requiredMissing = missingRequired();
    if (requiredMissing) {
      error = `${requiredMissing.label} is required.`;
      status = { text: error, severity: 'error' };
      changed();
      return;
    }
    for (const id of flow.submit.ensure ?? []) await startOperation(id, undefined, true);
    const blocked = blockedOperation();
    if (blocked) {
      error = failureMessages[blocked.id] ?? text(blocked.failureText);
      status = error ? { text: error, severity: 'error' } : null;
      changed();
      return;
    }
    const submittedFrom = stepIndex;
    await startOperation(flow.submit.operation);
    if (states[flow.submit.operation] !== 'succeeded') { stepIndex = submittedFrom; changed(); return; }
    await Promise.all((flow.submit.refresh ?? []).map(async target => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          host.refresh(target),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => reject(new Error('refresh-timeout')), 10_000);
            (timer as unknown as { unref?: () => void }).unref?.();
          }),
        ]);
      } catch { /* Refresh is best effort; submission remains successful. */ }
      finally { if (timer !== undefined) clearTimeout(timer); }
    }));
    done = true;
    if (flow.submit.done.mode === 'dismiss') close();
    changed();
  };

  const visibleFields = () => {
    const fields: string[] = [];
    for (const group of flow.steps[stepIndex].groups) {
      if (group.visibleWhen && !condition(group.visibleWhen)) continue;
      for (const field of group.fields) {
        if (field.visibleWhen && !condition(field.visibleWhen)) continue;
        fields.push(field.id ?? field.key ?? '');
      }
    }
    return fields.filter(Boolean);
  };
  const currentCamera = <T extends FormFlowCamera['type']>(type: T) => {
    const field = flow.steps[stepIndex].groups.flatMap(group => group.fields).find(item => item.camera?.type === type);
    return field && { key: field.key, camera: field.camera as Extract<FormFlowCamera, { type: T }> };
  };
  const fieldById = (id: string): FormFlowField | undefined => flow.steps[stepIndex].groups
    .flatMap(group => group.fields).find(field => (field.id ?? field.key) === id);

  flow.draft.forEach(definition => {
    if (definition.initial === undefined) return;
    const initial = evaluate(definition.initial);
    if (initial !== undefined) assignDraft(definition.key, initial, false);
  });
  void enterStep(0);

  const session: FlowSession = {
    snapshot() {
      const calls = pendingCalls.splice(0).map(call => ({
        ...call,
        data: maskIdempotency(call.data),
      }));
      return {
        step: flow.steps[stepIndex].id, draft: { ...draft }, touched: [...touched].sort(),
        ops: operationState(), calls, status, error, busy: blockingBusy(), canSubmit: submitReady(),
        visibleFields: visibleFields(), done,
      };
    },
    set(key, value) {
      if (closed) return;
      assignDraft(key, value, true);
      status = null; error = null; changed();
    },
    clear(key) {
      if (closed) return;
      delete draft[key];
      touched.add(key);
      status = null; error = null; changed();
    },
    async press(target) {
      if (closed) return;
      if (target === '__flow-back__') await runActions([{ type: 'back' }], true);
      else if (target === 'primary') await runActions(flow.steps[stepIndex].primary.do, true);
      else if (target === 'secondary') {
        if (flow.steps[stepIndex].secondary) await runActions(flow.steps[stepIndex].secondary!.do, true);
      } else {
        const [fieldId, presetIndex] = target.split(':');
        const field = fieldById(fieldId);
        if (field?.control === 'date-presets' && field.key) {
          const preset = field.presets?.[presetIndex === undefined ? 0 : Number(presetIndex)];
          if (preset) {
            const today = clockToday(host);
            const value = 'days' in preset.add ? addDays(today, preset.add.days) : addCalendarMonths(today, preset.add.months);
            setValue({ type: 'set', key: field.key, value: { type: 'operand', value: { type: 'literal', value } } }, true);
            await runActions(field.also ?? [], true);
          }
        } else if (field?.do) await runActions(field.do, true);
      }
    },
    async detect(value) {
      const field = currentCamera('detect');
      if (closed || !field?.key || present(draft[field.key])) return;
      const now = host.now().getTime();
      if (now - lastDetectedAt < field.camera.cooldownMs) return;
      if (field.camera.armedWhen && !condition(field.camera.armedWhen)) return;
      lastDetectedAt = now;
      assignDraft(field.key, value, true);
      status = null; error = null; changed();
      await runActions(field.camera.onValue, true);
    },
    async capture(dataUrl) {
      const field = currentCamera('photo');
      if (closed || !field) return;
      await runActions(field.camera.onCapture, true, dataUrl);
    },
    canGoBack() { return history.length > 0; },
    presetSelected(fieldId, presetIndex) {
      const field = fieldById(fieldId);
      const preset = field?.control === 'date-presets' ? field.presets?.[presetIndex] : undefined;
      if (!field?.key || !preset) return false;
      const today = clockToday(host);
      const date = 'days' in preset.add ? addDays(today, preset.add.days) : addCalendarMonths(today, preset.add.months);
      return draft[field.key] === date;
    },
    exit(options) {
      if (closed) return { action: 'close' };
      if (options?.confirmed) {
        close();
        return { action: 'close' };
      }
      const running = (flow.operations ?? []).find(operation => states[operation.id] === 'running'
        && operation.mode === 'blocking');
      if (running) {
        const policy = running.exitWhileBusy ?? flow.exit?.whileBusy;
        if (policy === 'confirm' && flow.exit?.confirm) return { action: 'confirm', ...flow.exit.confirm };
        close();
        return { action: 'close' };
      }
      if (flow.exit?.withChanges === 'confirm' && touched.size)
        return { action: 'confirm', reason: 'discard' };
      close();
      return { action: 'close' };
    },
    close,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
  flowEvaluators.set(session, { operand: value => evaluate(value), predicate: value => condition(value) });
  return session;

  function maskIdempotency(data: Json): Json {
    if (!isRecord(data)) return data;
    const output: Record<string, Json> = {};
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string' && [...idempotency.values()].some(entry => entry.value === value)) {
        const number = uuidNumbers.get(value) ?? uuidNumbers.size + 1;
        uuidNumbers.set(value, number);
        output[key] = `<uuid:${number}>`;
      } else output[key] = value;
    }
    return output;
  }
}
