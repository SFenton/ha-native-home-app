import type { Json } from '../types';
import { evaluateOperand, evaluatePredicate, unavailable, type Environment } from './evaluator';
import type { FormFlow, FormFlowAction, FormFlowCamera, FormFlowDraftKey, FormFlowField, FormFlowOperation } from './form-flow';
import type { FormFlowOperand, FormFlowPredicate } from './expression';
import { ActionEngine, ActionError, lowerFormOperation, type UploadPayload } from './action-engine';
import { readStructured } from './structured-read';
import { scheduleWeekdays } from './schedule-editor';
import { addDays as addCalendarDays } from './zoned-time';

export class FlowCallError extends Error {
  constructor(readonly reason: 'timeout' | 'transport') {
    super(reason);
    this.name = 'FlowCallError';
  }
}

export interface FlowHost {
  call(op: { id: string; service: string; target?: Json; data: Json; timeoutMs: number; response: boolean }): Promise<Json>;
  http?(op: { id: string; requestId: string; params: Json; body?: Json; upload?: UploadPayload; timeoutMs: number; response: boolean }): Promise<Json>;
  records?(providerId: string): { state: 'loading' | 'ready' | 'empty' | 'unavailable' | 'error'; records: Json[] };
  now(): Date;
  timeZone: string;
  uuid(): string;
  refresh(target: { providerId?: string; sourceId?: string }): Promise<void>;
}

export type FlowOperationState = 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped';
export interface FlowStatus { text: string; severity: 'info' | 'warning' | 'error' }
export interface FlowCallSnapshot { id: string; service: string; target?: Json; data: Json; upload?: { contentType: string; size: number } }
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
  blockingFailureMessage: string | null;
  hasUnrecoverableSubmitBlock: boolean;
  visibleFields: string[];
  done: boolean;
  structured?: { choices: Record<string, string>; rows: Record<string, string[]>; attachments: Record<string, { count: number; uploaded: number }>; invalid: string[] };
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
  reconcile(): void;
  addRow(key: string): void;
  removeRow(key: string, rowId: string): void;
  moveRow(key: string, rowId: string, toIndex: number): void;
  setRow(key: string, rowId: string, subKey: string, value: Json): void;
  clearRow(key: string, rowId: string, subKey: string): void;
  addAttachment(field: string, file: { data: Uint8Array; contentType: string; filename: string }): Promise<string | undefined>;
  removeAttachment(field: string, id: string): void;
  retryAttachment(field: string, id: string): Promise<void>;
  attachmentFiles(field: string): { id: string; filename: string; state: 'pending' | 'running' | 'succeeded' | 'failed' }[];
  choiceOptions(key: string): { value: string; label: string }[];
  rowFieldState(key: string, rowId: string, subKey: string): { visible: boolean; enabled: boolean };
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
  return addCalendarDays(date, days, { now: '', utcOffsetMinutes: 0, timeZone: 'UTC' }) ?? '';
}

export function createFlowSession(flow: FormFlow, base: Environment | (() => Environment), host: FlowHost): FlowSession {
  const listeners = new Set<() => void>();
  const drafts = new Map(flow.draft.map(draft => [draft.key, draft]));
  const operations = new Map((flow.operations ?? []).map(operation => [operation.id, operation]));
  const draft: Record<string, Json> = {};
  const touched = new Set<string>();
  const results: Record<string, Json> = {};
  const uuidNumbers = new Map<string, number>();
  const closedSnapshot = new Map<string, { state: FlowOperationState; failure?: string }>();
  const engine = new ActionEngine({ http: host.http, call: async op => {
    try { return await host.call(op); } catch (cause) { throw cause instanceof FlowCallError ? new ActionError(cause.reason) : cause; }
  }, uuid: host.uuid, notify: () => changed() });
  const pendingCalls: FlowCallSnapshot[] = [];
  const history: number[] = [];
  const visitedSteps = new Set<number>([0]);
  let stepIndex = 0;
  let status: FlowStatus | null = null;
  let error: string | null = null;
  let done = false;
  let closed = false;
  let lastDetectedAt = -Number.POSITIVE_INFINITY;
  const pending = new Set<string>(), assigned = new Set<string>(), invalid = new Set<string>(), rowNumbers = new Map<string, number>();
  const choices = new Map<string, { state: string; options: { value: string; label: string }[] }>();
  const bufferedChoices = new Map<string, { value: Json; byUser: boolean }>();
  const attachments = new Map<string, Map<string, { payload: UploadPayload; response?: Json; failed?: boolean; running?: boolean }>>();
  const uploadResponses = new Map<string, Json>();
  const attachmentFields = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields.filter(field => field.control === 'attachments')));
  const structured = flow.initialValues !== undefined || flow.draft.some(draft => ['string-list', 'weekdays', 'records'].includes(draft.kind) || draft.optionsFrom) || attachmentFields.length > 0;
  const pathValue = (value: Json, path: readonly string[]): Json | undefined => {
    let found: Json | undefined = value;
    for (const segment of path) { if (!isRecord(found) || !own(found, segment)) return undefined; found = found[segment]; }
    return found;
  };
  const resolveChoices = (key: string) => {
    const definition = drafts.get(key); const from = definition?.optionsFrom;
    if (!from) return;
    const old = choices.get(key);
    const result = from.from.type === 'records' ? host.records?.(from.from.providerId) : readStructured(from.from, typeof base === 'function' ? base() : base);
    const state = result && 'state' in result ? result.state : result?.status === 'loading' ? 'loading' : result?.status === 'unavailable' ? 'error' : 'ready';
    if (state === 'error' && old && ['ready', 'empty'].includes(old.state)) return;
    if (state === 'loading' || state === 'unavailable' || state === 'error') {
      choices.set(key, { state: state === 'unavailable' ? 'error' : state, options: definition.options ?? [] }); return;
    }
    const raw = result && 'records' in result ? result.records : result && 'value' in result ? result.value : undefined;
    if (!Array.isArray(raw) && raw !== null) { choices.set(key, { state: 'error', options: definition.options ?? [] }); return; }
    const options: { value: string; label: string }[] = [], seen = new Set<string>();
    for (const item of Array.isArray(raw) ? raw : []) {
      const value = from.valuePath ? pathValue(item, from.valuePath) : item;
      if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) continue;
      const normalized = String(value); if (!normalized.trim() || seen.has(normalized)) continue; seen.add(normalized);
      const label = from.labelPath ? pathValue(item, from.labelPath) : value;
      options.push({ value: normalized, label: typeof label === 'string' || typeof label === 'number' ? String(label) : normalized });
      if (options.length === 100) break;
    }
    choices.set(key, { state: options.length ? 'ready' : 'empty', options });
    const buffered = bufferedChoices.get(key);
    if (buffered) {
      bufferedChoices.delete(key);
      if (options.some(option => option.value === String(buffered.value))) {
        draft[key] = String(buffered.value);
        invalid.delete(key);
        if (!buffered.byUser) assigned.add(key);
      } else invalid.add(key);
    } else if (typeof draft[key] === 'string' && !options.some(option => option.value === draft[key])) {
      delete draft[key]; invalid.add(key);
      error = 'This choice is no longer available. Choose again.';
    }
  };
  const rowField = (key: string, row: Json, field: NonNullable<FormFlowField['repeat']>['fields'][number], index: number, predicate: 'visibleWhen' | 'enabledWhen' = 'visibleWhen'): boolean => {
    const values = isRecord(row) && isRecord(row.values) ? row.values : {};
    const projected = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, drafts.get(key)?.fields?.find(item => item.key === name)?.kind === 'weekdays' ? Array.isArray(value) ? value.length : 0 : value]));
    const env = typeof base === 'function' ? base() : base;
    return field[predicate] ? evaluatePredicate(field[predicate]!, { ...env, item: projected, index }) === 'yes' : true;
  };
  const rowValues = (key: string, row: Json, index: number): Json => {
    if (!isRecord(row) || !isRecord(row.values)) return row;
    const field = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields)).find(field => field.key === key && field.control === 'repeating-group');
    return Object.fromEntries(Object.entries(row.values).filter(([name]) => {
      const sub = field?.repeat?.fields.find(item => item.key === name);
      return !sub || rowField(key, row, sub, index);
    }));
  };
  const rowEditable = (key: string) => {
    if (closed || blockingBusy()) return false;
    const field = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields)).find(field => field.key === key && field.control === 'repeating-group');
    return !field?.enabledWhen || condition(field.enabledWhen);
  };
  const reconcile = () => {
    for (const key of pending) {
      const read = flow.initialValues?.[key]; if (!read || read.type !== 'source') continue;
      const result = readStructured(read, typeof base === 'function' ? base() : base); if (result.status === 'loading') continue;
      pending.delete(key); if (touched.has(key) || assigned.has(key)) continue;
      if (result.status === 'value') {
        if (result.value === null) delete draft[key];
        else assignDraft(key, result.value, false);
      }
    }
    for (const definition of flow.draft) if (definition.optionsFrom) resolveChoices(definition.key);
    changed();
  };

  const state = (id: string): FlowOperationState => {
    if (closed) return closedSnapshot.get(id)?.state ?? 'idle';
    const attachment = attachmentFields.find(field => field.attachments?.operation === id);
    if (attachment) {
      const files = [...(attachments.get(attachment.id!)?.values() ?? [])];
      if (files.some(file => file.running)) return 'running';
      if (files.some(file => file.failed)) return 'failed';
      if (files.length && files.every(file => file.response !== undefined)) return 'succeeded';
      return 'idle';
    }
    const found = engine.state(id);
    return found === 'cancelled' ? 'idle' : found;
  };
  const failureMessage = (id: string) => closed ? closedSnapshot.get(id)?.failure : engine.failure(id);
  const operationState = (): Record<string, FlowOperationState> =>
    Object.fromEntries((flow.operations ?? []).map(operation => [operation.id, state(operation.id)]));
  const changed = () => { listeners.forEach(listener => listener()); };

  const environment = (input?: Json, current?: { id: string; response: Json }, draftValues = draft): Environment => {
    const source = typeof base === 'function' ? base() : base;
    const ops = operationState();
    if (current) ops[current.id] = 'succeeded';
    return {
      ...source,
      flow: {
        draft: Object.fromEntries(Object.entries(draftValues).map(([key, value]) => [key, ['string-list', 'weekdays', 'records'].includes(drafts.get(key)?.kind ?? '') ? Array.isArray(value) ? value.length : 0 : value])), touched, results: current ? { ...results, [current.id]: current.response } : results,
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
    if (definition.kind === 'time' && typeof value === 'string') return value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value) ? value.slice(0, 5) : undefined;
    if (definition.kind === 'choice' && (typeof value === 'string' || typeof value === 'number' && Number.isFinite(value))) {
      const normalized = String(value);
      if (definition.optionsFrom ? choices.get(definition.key)?.options.some(option => option.value === normalized) : definition.options?.some(option => option.value === normalized)) return normalized;
    }
    if (definition.kind === 'string-list' && Array.isArray(value) && value.every(item => typeof item === 'string')) {
      const list = value.map(item => String(item).trim()).filter(Boolean);
      if (list.length > (definition.maxItems ?? 20) || list.length < (definition.minItems ?? 0) || list.some(item => item.length > (definition.itemMaxLength ?? 200))) return undefined;
      return list;
    }
    if (definition.kind === 'weekdays' && Array.isArray(value) && value.every(item => typeof item === 'string' && (scheduleWeekdays as readonly string[]).includes(item))) {
      const days = scheduleWeekdays.filter(day => value.includes(day)); return days.length >= (definition.minItems ?? 0) ? days : undefined;
    }
    if (definition.kind === 'records' && Array.isArray(value) && value.length <= (definition.maxItems ?? 0)) {
      const rows: Json[] = [];
      for (const item of value) {
        if (!isRecord(item)) return undefined;
        const values = isRecord(item.values) ? item.values : item;
        const output: Record<string, Json> = {};
        for (const field of definition.fields ?? []) if (own(values, field.key)) {
          const coerced = coerceDraft(field as FormFlowDraftKey, values[field.key]); if (coerced === undefined) return undefined; output[field.key] = coerced;
        }
        const id = typeof item.id === 'string' && item.id.startsWith('r') && isRecord(item.values) ? item.id : `r${(rowNumbers.get(definition.key) ?? 0) + 1}`;
        rowNumbers.set(definition.key, Math.max(rowNumbers.get(definition.key) ?? 0, Number(id.slice(1)) || 0));
        rows.push({ id, values: output });
      }
      while (rows.length < (definition.minItems ?? 0)) rows.push({ id: `r${(rowNumbers.get(definition.key) ?? 0) + 1}`, values: {} }), rowNumbers.set(definition.key, (rowNumbers.get(definition.key) ?? 0) + 1);
      return rows;
    }
    return undefined;
  };
  const assignDraft = (key: string, value: Json, byUser: boolean) => {
    const definition = drafts.get(key);
    if (definition?.kind === 'choice' && definition.optionsFrom && (typeof value === 'string' || typeof value === 'number' && Number.isFinite(value)) && !['ready', 'empty'].includes(choices.get(key)?.state ?? '')) {
      bufferedChoices.set(key, { value, byUser });
      if (byUser) { touched.add(key); invalid.delete(key); }
      return true;
    }
    if (byUser) bufferedChoices.delete(key);
    const coerced = definition ? coerceDraft(definition, value) : undefined;
    if (coerced === undefined) {
      if (definition?.kind === 'choice' && definition.optionsFrom && (byUser || ['ready', 'empty'].includes(choices.get(key)?.state ?? ''))) invalid.add(key);
      return false;
    }
    if (definition?.kind === 'choice' && definition.optionsFrom) bufferedChoices.delete(key);
    draft[key] = coerced;
    if (byUser) invalid.delete(key);
    if (!byUser) assigned.add(key);
    if (byUser) touched.add(key);
    return true;
  };
  const clearDraft = (key: string, byUser: boolean) => {
    bufferedChoices.delete(key);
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

  const close = () => {
    if (closed) return;
    for (const operation of flow.operations ?? []) {
      const current = state(operation.id);
      if (current !== 'running') closedSnapshot.set(operation.id, { state: current, failure: engine.failure(operation.id) });
    }
    engine.clear();
    attachments.clear();
    uploadResponses.clear();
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
      if ('key' in entry && entry.value !== undefined) {
        const found = evaluate(entry.value, input);
        if (found !== undefined) data[entry.key] = found;
      } else if ('key' in entry && entry.draft !== undefined) {
        const raw = draft[entry.draft], definition = drafts.get(entry.draft);
        if (raw === undefined) continue;
        if (entry.pluck && Array.isArray(raw)) data[entry.key] = raw.flatMap((row, index) => { const values = rowValues(entry.draft!, row, index); return isRecord(values) && own(values, entry.pluck!) ? [values[entry.pluck!]] : []; });
        else if (entry.as === 'csv' && Array.isArray(raw)) { if (raw.some(item => typeof item === 'string' && item.includes(','))) return new Error('csv'); data[entry.key] = raw.join(','); }
        else if (definition?.kind === 'records' && Array.isArray(raw)) data[entry.key] = raw.map((row, index) => rowValues(entry.draft!, row, index));
        else data[entry.key] = raw;
      } else if ('key' in entry && entry.uploads !== undefined) {
        const field = attachmentFields.find(field => field.id === entry.uploads);
        if (field?.visibleWhen && !condition(field.visibleWhen)) { data[entry.key] = []; continue; }
        const files = [...(attachments.get(entry.uploads)?.values() ?? [])];
        if (files.some(file => file.failed || file.response === undefined || entry.path && valueAtPath(file.response, entry.path) === undefined || entry.path && valueAtPath(file.response, entry.path) === null)) return new Error('upload');
        data[entry.key] = files.map(file => entry.path ? valueAtPath(file.response, entry.path) : file.response).filter((value): value is Json => value !== undefined && value !== null);
      } else if ('pick' in entry) {
        const baseValue = state(entry.from.operation) === 'succeeded'
          ? valueAtPath(results[entry.from.operation], entry.from.path) : undefined;
        if (!isRecord(baseValue)) continue;
        for (const key of entry.pick) if (own(baseValue, key) && present(baseValue[key])) data[key] = baseValue[key];
      }
    }
    const responseData: Json = data;
    const ordered: Json = target === undefined ? { data: responseData } : { target, data: responseData };
    return { ...(target === undefined ? {} : { target }), data: responseData, fingerprint: canonical(ordered) };
  };
  const failed = (operation: FormFlowOperation, response?: Json) => {
    const message = failureMessage(operation.id) ?? '';
    if (message) {
      error = message;
      status = { text: message, severity: 'error' };
    }
    if (response === undefined) console.warn(`Form flow operation ${operation.id} failed:`, 'transport');
    changed();
  };

  const startOperation = (id: string, input?: Json, sameInput = false, clearStatus = true, upload?: UploadPayload): Promise<void> => {
    const operation = operations.get(id);
    if (!operation) return Promise.resolve();
    if (operation.when && !condition(operation.when)) {
      engine.skip(id);
      changed();
      return Promise.resolve();
    }
    if (clearStatus) { status = null; error = null; }
    const evaluated = operationInput(operation, input);
    if (evaluated instanceof Error) {
      engine.cancel(id);
      engine.rejectUnresolved(id, text(operation.failureText));
      failed(operation);
      return Promise.resolve();
    }
    const reusesInput = sameInput || operation.reuse === 'same-input';
    const body = operation.http?.body ? evaluate(operation.http.body, input) : undefined;
    const normalized = lowerFormOperation(operation, evaluated.target, evaluated.data, upload);
    const fingerprint = canonical({ target: evaluated.target ?? null, data: evaluated.data, ...(body !== undefined ? { body } : {}), ...(upload ? { upload: { identity: upload.identity, contentType: upload.contentType, filename: upload.filename } } : {}) });
    const attachment = upload && [...attachments.values()].some(files => files.has(upload.id));
    const callId = attachment ? `${id}#${upload.id}` : id;
    const attempt = engine.call({ ...normalized, id: callId, ...(normalized.http && body !== undefined ? { http: { ...normalized.http, body } } : {}), fingerprint, policy: reusesInput ? 'reuse' : 'replace',
      accept: response => !operation.failWhen || !condition(operation.failWhen, { id, response }),
      failureMessage: response => text(operation.failureText, response === undefined ? undefined : { id, response }),
    }, { queue: true, ...(attachment ? { controlKey: callId } : {}), started: call => {
      if (operation.idempotencyKey && isRecord(call.data) && typeof call.data[operation.idempotencyKey] === 'string') {
        const value = call.data[operation.idempotencyKey];
        if (typeof value === 'string' && !uuidNumbers.has(value)) uuidNumbers.set(value, uuidNumbers.size + 1);
      }
      pendingCalls.push({ id: callId, service: operation.service ?? operation.http!.requestId, ...(call.target === undefined ? {} : { target: call.target }), data: call.data, ...(attachment ? { upload: { contentType: upload.contentType, size: upload.data.byteLength } } : {}) });
      changed();
    }, succeeded: response => {
      const current = { id, response };
      results[id] = response;
      if (attachment) uploadResponses.set(upload.id, response);
      for (const assignment of operation.assign ?? []) {
        if (assignment.when && !condition(assignment.when, current)) continue;
        if (assignment.policy === 'untouched' && touched.has(assignment.key)) continue;
        const value = evaluate(assignment.value, input, current);
        if (value !== undefined) assignDraft(assignment.key, value, false);
      }
      const matched = (operation.status ?? []).find(entry => !entry.when || condition(entry.when, current));
      if (matched) status = { text: text(matched.text, current), severity: matched.severity };
      changed();
      for (const next of operation.then ?? []) void startOperation(next, input, false, false, upload);
    }, failed: response => failed(operation, response) });
    return attempt.then(() => {});
  };

  const enterStep = async (index: number) => {
    for (const definition of flow.draft) if (definition.optionsFrom) resolveChoices(definition.key);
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
          engine.cancel(action.operation);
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

  const blockingBusy = () => (flow.operations ?? []).some(operation => operation.mode === 'blocking' && state(operation.id) === 'running');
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
        for (const field of group.fields) if (field.control === 'repeating-group' && field.key && (!field.visibleWhen || condition(field.visibleWhen))) {
          const rows = draft[field.key]; if (!Array.isArray(rows)) continue;
          for (const [index, row] of rows.entries()) for (const sub of field.repeat?.fields ?? []) if (sub.required && rowField(field.key, row, sub, index) && (!isRecord(row) || !isRecord(row.values) || !requiredPresent(row.values[sub.key]))) {
            error = `${field.repeat?.itemTitle.replace('{n}', String(index + 1))}: ${sub.label} is required.`; return field;
          }
        }
      }
    }
    return undefined;
  };
  const blockedOperation = () => (flow.operations ?? []).find(operation => operation.blocksSubmit
    && state(operation.id) === 'failed');
  const requiresSatisfied = () => {
    if (!flow.submit.requires) return true;
    const values = Object.fromEntries(Object.entries(draft).filter((entry): entry is [string, Json] =>
      typeof entry[1] !== 'string' || entry[1].trim().length > 0));
    return evaluatePredicate(flow.submit.requires, environment(undefined, undefined, values)) === 'yes';
  };
  const submitReady = () => !blockingBusy() && !blockedOperation() && invalid.size === 0;
  const blockingFailureMessage = () => {
    const blocked = blockedOperation();
    return blocked ? failureMessage(blocked.id) ?? text(blocked.failureText) : null;
  };
  const hasUnrecoverableSubmitBlock = () => {
    const blocked = blockedOperation();
    return !!blocked && !(flow.submit.ensure ?? []).includes(blocked.id);
  };

  const submit = async () => {
    if (invalid.size) {
      error = 'This choice is no longer available. Choose again.';
      status = { text: error, severity: 'error' };
      changed();
      return;
    }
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
    for (const field of attachmentFields) {
      if (field.visibleWhen && !condition(field.visibleWhen)) continue;
      for (const [id, item] of attachments.get(field.id!) ?? []) if (item.response === undefined && !item.failed) {
        try { item.running = true; changed(); await startOperation(field.attachments!.operation, undefined, false, true, item.payload); item.response = uploadResponses.get(id); if (item.response === undefined) item.failed = true; }
        catch { item.failed = true; }
        finally { item.running = false; changed(); }
        if (item.failed) { error = 'Upload failed. Retry this file.'; status = { text: error, severity: 'error' }; changed(); return; }
      }
      if ([...(attachments.get(field.id!)?.values() ?? [])].some(item => item.failed)) return;
    }
    const blocked = blockedOperation();
    if (blocked) {
      error = failureMessage(blocked.id) ?? text(blocked.failureText);
      status = error ? { text: error, severity: 'error' } : null;
      changed();
      return;
    }
    const submittedFrom = stepIndex;
    await startOperation(flow.submit.operation);
    if (state(flow.submit.operation) !== 'succeeded') { stepIndex = submittedFrom; changed(); return; }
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
    if (definition.optionsFrom) resolveChoices(definition.key);
    const authored = flow.initialValues?.[definition.key];
    if (authored?.type === 'source') {
      const found = readStructured(authored, typeof base === 'function' ? base() : base);
      if (found.status === 'loading') pending.add(definition.key);
      if (found.status === 'value') {
        if (found.value !== null) {
          const assigned = assignDraft(definition.key, found.value, false);
          if (definition.kind === 'choice' && definition.optionsFrom && (assigned || ['ready', 'empty'].includes(choices.get(definition.key)?.state ?? ''))) return;
        }
        if (found.value === null || coerceDraft(definition, found.value) !== undefined) return;
      }
    } else if (authored) {
      const found = evaluate(authored);
      if (found !== undefined) {
        const assigned = assignDraft(definition.key, found, false);
        if (assigned || definition.kind === 'choice' && definition.optionsFrom && ['ready', 'empty'].includes(choices.get(definition.key)?.state ?? '')) return;
      }
    }
    if (definition.initial) { const initial = evaluate(definition.initial); if (initial !== undefined) assignDraft(definition.key, initial, false); }
    if (definition.kind === 'records' && definition.minItems) assignDraft(definition.key, [], false);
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
        ...(structured ? { structured: { choices: Object.fromEntries([...choices].map(([key, choice]) => [key, choice.state])), rows: Object.fromEntries(flow.draft.filter(definition => definition.kind === 'records').map(definition => [definition.key, Array.isArray(draft[definition.key]) ? (draft[definition.key] as Json[]).flatMap(row => isRecord(row) && typeof row.id === 'string' ? [row.id] : []) : []])), attachments: Object.fromEntries([...attachments].map(([key, files]) => [key, { count: files.size, uploaded: [...files.values()].filter(file => file.response !== undefined).length }])), invalid: [...invalid] } } : {}),
        ops: operationState(), calls, status, error, busy: blockingBusy(), canSubmit: !blockingBusy() && !hasUnrecoverableSubmitBlock() && invalid.size === 0, blockingFailureMessage: blockingFailureMessage(), hasUnrecoverableSubmitBlock: hasUnrecoverableSubmitBlock(),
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
      bufferedChoices.delete(key);
      delete draft[key];
      touched.add(key);
      invalid.delete(key);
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
      const bytes = typeof dataUrl === 'string' && dataUrl.includes(',') ? Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), char => char.charCodeAt(0)) : new Uint8Array();
      const upload = { id: host.uuid(), identity: host.uuid(), data: bytes, contentType: 'image/jpeg', filename: 'capture.jpg' };
      const needsUpload = field.camera.onCapture.some(action => action.type === 'run' && operations.get(action.operation)?.http?.upload);
      if (needsUpload) upload.identity = await digest(bytes, upload.identity);
      await runCapture(field.camera.onCapture, dataUrl, upload);
    },
    reconcile,
    choiceOptions(key) { return choices.get(key)?.options ?? drafts.get(key)?.options ?? []; },
    rowFieldState(key, rowId, subKey) {
      const field = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields)).find(field => field.key === key && field.control === 'repeating-group')?.repeat?.fields.find(field => field.key === subKey);
      const rows = draft[key], index = Array.isArray(rows) ? rows.findIndex(row => isRecord(row) && row.id === rowId) : -1;
      return { visible: field && index >= 0 && Array.isArray(rows) ? rowField(key, rows[index], field, index) : true, enabled: field && index >= 0 && Array.isArray(rows) ? rowField(key, rows[index], field, index, 'enabledWhen') : true };
    },
    addRow(key) { if (!rowEditable(key)) return; const definition = drafts.get(key); if (!definition || definition.kind !== 'records') return; const rows = Array.isArray(draft[key]) ? draft[key] as Json[] : []; if (rows.length >= (definition.maxItems ?? 0)) return; const id = `r${(rowNumbers.get(key) ?? 0) + 1}`; rowNumbers.set(key, (rowNumbers.get(key) ?? 0) + 1); draft[key] = [...rows, { id, values: {} }]; touched.add(key); changed(); },
    removeRow(key, rowId) { if (!rowEditable(key)) return; const rows = draft[key]; if (!Array.isArray(rows) || rows.length <= (drafts.get(key)?.minItems ?? 0)) return; draft[key] = rows.filter(row => !isRecord(row) || row.id !== rowId); touched.add(key); changed(); },
    moveRow(key, rowId, toIndex) { if (!rowEditable(key)) return; const rows = draft[key]; if (!Array.isArray(rows) || drafts.get(key)?.kind !== 'records') return; const index = rows.findIndex(row => isRecord(row) && row.id === rowId); if (index < 0) return; const next = [...rows]; const [row] = next.splice(index, 1); next.splice(Math.max(0, Math.min(next.length, toIndex)), 0, row); draft[key] = next; touched.add(key); changed(); },
    setRow(key, rowId, subKey, value) { if (!rowEditable(key)) return; const rows = draft[key]; if (!Array.isArray(rows)) return; draft[key] = rows.map(row => isRecord(row) && row.id === rowId && isRecord(row.values) ? { ...row, values: { ...row.values, [subKey]: value } } : row); touched.add(key); changed(); },
    clearRow(key, rowId, subKey) { if (!rowEditable(key)) return; const rows = draft[key]; if (!Array.isArray(rows)) return; draft[key] = rows.map(row => { if (!isRecord(row) || row.id !== rowId || !isRecord(row.values)) return row; const values = { ...row.values }; delete values[subKey]; return { ...row, values }; }); touched.add(key); changed(); },
    async addAttachment(key, file) {
      const field = attachmentFields.find(field => field.id === key), config = field?.attachments; if (!config) return 'Unknown attachment field.';
      if (file.data.byteLength > config.maxFileBytes) return 'This file is too large.';
      if (!config.accept.some(type => type.endsWith('/*') ? file.contentType.startsWith(type.slice(0, -1)) : type === file.contentType)) return 'This file type is not supported.';
      const files = attachments.get(key) ?? new Map<string, { payload: UploadPayload; response?: Json; failed?: boolean; running?: boolean }>();
      if (files.size >= config.maxFiles) return 'Too many files.';
      if ([...attachments.values()].flatMap(map => [...map.values()]).reduce((sum, item) => sum + item.payload.data.byteLength, 0) + file.data.byteLength > 30 * 1024 * 1024) return 'This session has too many files.';
      if (!/^[^\r\n]+$/.test(file.contentType)) return 'Invalid content type.';
      const id = host.uuid(); files.set(id, { payload: { ...file, id, identity: await digest(file.data, host.uuid()) } }); attachments.set(key, files); touched.add(key); changed(); return undefined;
    },
    removeAttachment(key, id) { attachments.get(key)?.delete(id); touched.add(key); changed(); },
    attachmentFiles(key) { return [...(attachments.get(key) ?? [])].map(([id, item]) => ({ id, filename: item.payload.filename, state: item.running ? 'running' : item.failed ? 'failed' : item.response !== undefined ? 'succeeded' : 'pending' })); },
    async retryAttachment(key, id) { const field = attachmentFields.find(field => field.id === key), file = attachments.get(key)?.get(id); if (!field?.attachments || !file || file.response !== undefined) return; file.failed = false; file.running = true; changed(); await startOperation(field.attachments.operation, undefined, false, true, file.payload); file.response = uploadResponses.get(id); file.failed = file.response === undefined; file.running = false; changed(); },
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
      const running = (flow.operations ?? []).find(operation => state(operation.id) === 'running'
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

  async function runCapture(actions: readonly FormFlowAction[], input: Json, upload: UploadPayload) {
    for (const action of actions) if (action.type === 'run') {
      const attempt = startOperation(action.operation, input, false, true, upload);
      if (operations.get(action.operation)?.mode === 'blocking') await attempt;
    }
    for (const action of actions) if (action.type !== 'run') await runActions([action], true, input);
  }

  async function digest(data: Uint8Array, fallback: string): Promise<string> {
    if (globalThis.crypto?.subtle) return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data as BufferSource))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return fallback;
  }

  function maskIdempotency(data: Json): Json {
    if (!isRecord(data)) return data;
    const output: Record<string, Json> = {};
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string' && uuidNumbers.has(value)) {
        const number = uuidNumbers.get(value) ?? uuidNumbers.size + 1;
        uuidNumbers.set(value, number);
        output[key] = `<uuid:${number}>`;
      } else output[key] = value;
    }
    return output;
  }
}
