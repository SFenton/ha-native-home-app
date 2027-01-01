import { useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { READY_KEY, REGISTRY_KEY } from '../../preview2/live-house';
import { ApiError, fetchEntityRegistry, request } from '../../api';
import type { Json } from '../../shared/types';
import { resolveRequest, resolveServiceCall, resolveHttpParams, selectorValues, selectRegistry, type FlowContext, type PipelineInputs, type PipelineOperand, type RegistrySnapshot } from '../../shared/composition/pipeline';
import { operandChildren } from '../../shared/composition/expression';
import { useWorkspaceData } from '../pickers/WorkspaceData';
import { studioClock } from './useFlowData';
import { emptyPage, mergePage, type PageState } from '../../shared/composition/pipeline/paging';
import { evaluatePipeline } from '../../shared/composition/pipeline';
import { loadServices } from '../pickers/services';
import { REFUSED_DOMAINS } from '../../shared/composition/form-flow-services';
import { RenderCtx } from '../../preview2/render-context';
import { createEnvironment, emptyOverlay } from '../../preview2/projections';
import type { CompositionDocument } from '../../shared/composition/schema';

/**
 * Running a flow against live Home Assistant (studio-ux2 L-flowrun). The Studio's server makes the one read-only request the flow asks for
 * (`POST /native/api/ha/flow-run`); the page runs the steps itself on what comes back, so every step's result keeps following the draft.
 * Only a service and a live list need the server: a group of entities and an attribute are read from the house the page already streams.
 *
 * One store per flow, so the run bar, the outline and every step page share one request. A run is asked for when the request changes, after
 * {@link RUN_DEBOUNCE_MS}, and again when an entity the flow watches changes on the live stream. The last answer stays while the next one is
 * on its way ("No reload"); a failure keeps it too and says why.
 */
export const RUN_DEBOUNCE_MS = 600;

/** What the server answered. */
export interface LiveAnswer { response: Json; at: string; items?: number; trimmed?: boolean; registry?: RegistrySnapshot }
/** What the page knows about a flow's live run. `answer` is the last good one for the current request. */
export interface LiveRun { answer?: LiveAnswer; error?: string; running: boolean }

interface Entry { state: LiveRun & { requestKey?: string }; listeners: Set<() => void>; lastKey?: string; timer?: ReturnType<typeof setTimeout>; sequence: number; controller?: AbortController; pending?: Promise<void>; finish?: () => void; consumers: number; last?: number }
interface PagingEntry { state: PageState; listeners: Set<() => void>; key?: string; identity?: string; authored?: string; timer?: ReturnType<typeof setTimeout>; busy?: boolean; generation: number; consumers: number; controller?: AbortController; pending?: Promise<void>; finish?: () => void; refreshing?: boolean; mode?: 'edit' | 'use'; last?: number }
const pages = new Map<string, PagingEntry>();
const refreshers = new Map<string, () => Promise<void>>();
const baseRows = new Map<string, readonly Json[]>();
export function rememberRows(sourceId: string, rows: readonly Json[]) { baseRows.set(sourceId, rows); }
export function rememberedRows(sourceId: string): readonly Json[] { return baseRows.get(sourceId) ?? []; }
const publishes = new Set<(sourceId: string, rows: readonly Json[], change: 'replace' | 'append', complete: boolean) => void>();
export function subscribeSourcePublishes(listener: (sourceId: string, rows: readonly Json[], change: 'replace' | 'append', complete: boolean) => void) { publishes.add(listener); return () => { publishes.delete(listener); }; }
export function refreshFlow(sourceId: string): Promise<void> { return refreshers.get(sourceId)?.() ?? Promise.resolve(); }
const published = (sourceId: string, rows: readonly Json[], change: 'replace' | 'append', complete: boolean) => { for (const listener of publishes) listener(sourceId, rows, change, complete); };
const pageOf = (flowId: string): PagingEntry => { let entry = pages.get(flowId); if (!entry) { entry = { state: emptyPage(), listeners: new Set(), generation: 0, consumers: 0 }; pages.set(flowId, entry); } return entry; };
const publishPage = (entry: PagingEntry, state: PageState) => { entry.state = state; entry.listeners.forEach(listener => listener()); };
const cancelPage = (entry: PagingEntry) => {
  clearTimeout(entry.timer); entry.timer = undefined; entry.generation++; entry.controller?.abort(); entry.controller = undefined; entry.busy = false; entry.refreshing = false; entry.key = undefined;
  entry.finish?.(); entry.finish = undefined; entry.pending = undefined;
};
export function resetPages() { for (const entry of pages.values()) cancelPage(entry); pages.clear(); }
const entries = new Map<string, Entry>();
const idle: LiveRun = { running: false };
const entryOf = (flowId: string): Entry => {
  let entry = entries.get(flowId);
  if (!entry) { entry = { state: { running: false }, listeners: new Set(), sequence: 0, consumers: 0 }; entries.set(flowId, entry); }
  return entry;
};
const publish = (entry: Entry, state: Entry['state']) => { entry.state = state; entry.listeners.forEach(listener => listener()); };
const cancel = (entry: Entry) => {
  clearTimeout(entry.timer); entry.timer = undefined; entry.sequence++; entry.controller?.abort(); entry.controller = undefined;
  entry.lastKey = undefined; entry.finish?.(); entry.finish = undefined; entry.pending = undefined;
  if (entry.state.running) publish(entry, { ...entry.state, running: false });
};
const release = (entry: Entry) => {
  cancel(entry);
  entry.state = { running: false };
};
/** Forgets every run (tests). */
export function resetLiveRuns(): void { for (const entry of entries.values()) cancel(entry); entries.clear(); tries.clear(); tryListeners.forEach(listener => listener()); resetPages(); refreshers.clear(); }

const tries = new Map<string, Record<string, Json>>();
const tryListeners = new Set<() => void>();
export function tryValues(flowId: string): Record<string, Json> { return tries.get(flowId) ?? {}; }
export function setTryValue(flowId: string, name: string, value: Json | undefined): void {
  const next = { ...tryValues(flowId) };
  if (value === undefined) delete next[name]; else next[name] = value;
  tries.set(flowId, next); tryListeners.forEach(listener => listener());
}
export function subscribeTryValues(listener: () => void): () => void { tryListeners.add(listener); return () => { tryListeners.delete(listener); }; }
export function tryContext(inputs: PipelineInputs, values: Record<string, Json>): Pick<FlowContext, 'localState' | 'presentArgs'> {
  const localState: Record<string, Json> = {}, presentArgs: Record<string, Json> = {};
  for (const parameter of inputs.parameters) {
    if (!Object.hasOwn(values, parameter.name)) continue;
    const operand = parameter.value;
    if (operand.type === 'read' && operand.from.type === 'local-state') localState[operand.from.stateId] = values[parameter.name];
    else if (operand.type === 'present-arg') presentArgs[operand.name] = values[parameter.name];
  }
  return { localState, presentArgs };
}
export function triedInputs(inputs: PipelineInputs, values: Record<string, Json>): PipelineInputs {
  return { ...inputs, parameters: inputs.parameters.map(parameter => Object.hasOwn(values, parameter.name) ? { ...parameter, value: { type: 'literal', value: values[parameter.name] } } : parameter) };
}

/** Whether the flow needs the server: a service or a live list. */
export const needsServer = (inputs: PipelineInputs): boolean => inputs.request.type === 'service-response' || inputs.request.type === 'http-request' || inputs.request.type === 'ha-subscription' || inputs.request.type === 'entities' && Boolean(inputs.request.selector);

/** The entities whose change should run the flow again: a live list's own, a service's target and its refresh list. */
export function watchedEntities(inputs: PipelineInputs): string[] {
  const { request, refresh } = inputs, ids = new Set<string>();
  if (request.type === 'ha-subscription' && request.entityId.type === 'literal' && typeof request.entityId.value === 'string') ids.add(request.entityId.value);
  if (request.type === 'service-response') {
    const target = request.target?.entity_id;
    if (target?.type === 'literal' && typeof target.value === 'string') ids.add(target.value);
    for (const id of refresh?.entityIds ?? []) if (id.type === 'literal' && typeof id.value === 'string') ids.add(id.value);
  }
  if (request.type === 'entities' && request.selector) for (const id of Object.keys(houseEntityIds(inputs))) ids.add(id);
  return [...ids];
}
const houseEntityIds = (inputs: PipelineInputs): Record<string, true> => Object.fromEntries((selectorCache.get(JSON.stringify(inputs.request))?.ids ?? []).map(id => [id, true]));
const selectorCache = new Map<string, { ids: string[]; revision: number; membership: string; criteria: string; truncated: boolean }>();
export function selectorMembership(inputs: PipelineInputs, registry: RegistrySnapshot, states: Iterable<string>) {
  const request = resolveRequest(inputs, { clock: studioClock(), ...tryContext(inputs, tryValues(inputs.title)) });
  const selector = request.type === 'entities' ? selectorValues(request.selector) : undefined;
  if (!selector) return { ids: [], truncated: false };
  const key = JSON.stringify(inputs.request), criteria = JSON.stringify(selector), all = [...states], membership = all.sort().join(',');
  const cached = selectorCache.get(key);
  if (cached?.revision === registry.revision && cached.membership === membership && cached.criteria === criteria) return { ids: cached.ids, truncated: cached.truncated };
  const result = selectRegistry(selector, registry, all);
  selectorCache.set(key, { ids: result.ids, revision: registry.revision, membership, criteria, truncated: result.truncated });
  return result;
}
let registryPromise: Promise<RegistrySnapshot> | undefined;
let registryLast: RegistrySnapshot | undefined;
export function registryData(): RegistrySnapshot | undefined { return registryLast; }
export function subscribeRegistry(listener: () => void): () => void { registryListeners.add(listener); return () => { registryListeners.delete(listener); }; }
const registryListeners = new Set<() => void>();
export function loadRegistry(force = false): Promise<RegistrySnapshot> {
  if (registryPromise) return registryPromise;
  if (registryLast && !force) return Promise.resolve(registryLast);
  registryPromise = fetchEntityRegistry().then(value => { registryLast = value; registryListeners.forEach(listener => listener()); return value; }).finally(() => { registryPromise = undefined; });
  return registryPromise;
}
/** What the server's answer depends on: the request and the inputs it reads. Editing a step does not change it. */
export const requestKeyOf = (inputs: PipelineInputs): string => JSON.stringify([inputs.request, inputs.parameters]);

function localReads(operand: PipelineOperand, found = new Set<string>()): Set<string> {
  if (operand.type === 'read' && operand.from.type === 'local-state') found.add(operand.from.stateId);
  for (const child of operandChildren(operand)) localReads(child, found);
  return found;
}
function localDelay(inputs: PipelineInputs, previous: string, current: string): number {
  const old = JSON.parse(previous || '{}') as Record<string, Json>, next = JSON.parse(current || '{}') as Record<string, Json>;
  const changed = new Set([...Object.keys(old), ...Object.keys(next)].filter(id => old[id] !== next[id]));
  return Math.max(0, ...inputs.parameters.filter(parameter => [...localReads(parameter.value)].some(id => changed.has(id))).map(parameter => parameter.debounceMs ?? 250));
}
function evaluatedIdentity(inputs: PipelineInputs, context: FlowContext): string {
  const request = resolveRequest(inputs, context);
  if (request.type === 'service-response') { const call = resolveServiceCall(inputs, context); return JSON.stringify([request.type, request.domain, request.service, call?.target]); }
  if (request.type === 'http-request') return JSON.stringify([request.type, request.requestId, resolveHttpParams(inputs, context)]);
  if (request.type === 'entity-attribute' || request.type === 'ha-subscription') return JSON.stringify([request.type, request.entityId]);
  if (request.type === 'entities') return JSON.stringify([request.type, request.entityIds, request.selector]);
  return JSON.stringify([request.type]);
}

function resolvedServiceInputs(inputs: PipelineInputs, context: FlowContext): PipelineInputs {
  const request = inputs.request;
  if (request.type !== 'service-response') return inputs;
  const call = resolveServiceCall(inputs, context);
  if (!call) return inputs;
  const target = request.target && Object.fromEntries(Object.entries(request.target).map(([name, operand]) => [name, operand?.type === 'literal' || !Object.hasOwn(call.target, name) ? operand : { type: 'literal' as const, value: call.target[name] }]));
  const data = request.data && { ...request.data, fields: Object.fromEntries(Object.entries(request.data.fields).map(([name, operand]) => [name, operand.type === 'literal' || !Object.hasOwn(call.data, name) ? operand : { type: 'literal' as const, value: call.data[name] }])) };
  return { ...inputs, request: { ...request, ...(target ? { target } : {}), ...(data ? { data } : {}) } };
}

function sourceDependencies(inputs: PipelineInputs, sources?: CompositionDocument['dataSources']): CompositionDocument['dataSources'] | undefined {
  if (!sources) return undefined;
  const ids = new Set<string>(), collect = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (!value || typeof value !== 'object') return;
    const object = value as Record<string, unknown>;
    if (object.type === 'read' && object.from && typeof object.from === 'object') {
      const from = object.from as Record<string, unknown>;
      if (from.type === 'source' && typeof from.sourceId === 'string') ids.add(from.sourceId);
    }
    Object.values(object).forEach(collect);
  };
  collect(inputs);
  for (const id of ids) { const source = sources.find(item => item.id === id); if (source) collect(source); }
  return sources.filter(source => ids.has(source.id));
}

export function usePagedRecords(flowId: string, inputs: PipelineInputs, mode: 'edit' | 'use' = 'edit', context?: Pick<FlowContext, 'localState' | 'presentArgs'>): PageState & { loadMore: () => void; refreshing?: boolean } {
  const { house, flowRequest = request, flowServices = loadServices, sources } = useWorkspaceData();
  const render = useContext(RenderCtx);
  const enabled = inputs.request.type === 'service-response' && Boolean(inputs.request.paging);
  const values = useSyncExternalStore(subscribeTryValues, () => JSON.stringify(tryValues(flowId)));
  const entry = pageOf(flowId);
  const present = JSON.stringify(context?.presentArgs ?? {}), local = JSON.stringify(context?.localState ?? {});
  const read = (id: string, path: string[]): Json | undefined => { const found = (render?.env ?? (house && sources ? createEnvironment({ dataSources: sources }, house, emptyOverlay, undefined, studioClock(), context?.presentArgs) : undefined))?.read(id, path); return found?.status === 'value' ? found.value : undefined; };
  const frame = { clock: studioClock(), viewer: house?.viewer, localState: { ...tryContext(inputs, tryValues(flowId)).localState, ...context?.localState }, presentArgs: { ...tryContext(inputs, tryValues(flowId)).presentArgs, ...context?.presentArgs }, read };
  const authored = `${requestKeyOf(inputs)}|${values}|${present}`;
  const identity = `${authored}|${evaluatedIdentity(inputs, frame)}`;
  const key = `${identity}|${local}`;
  const state = useSyncExternalStore(listener => { entry.listeners.add(listener); return () => { entry.listeners.delete(listener); }; }, () => entry.state);
  const viewer = house?.viewer;
  useEffect(() => {
    entry.consumers++;
    return () => { entry.consumers--; if (!entry.consumers) { cancelPage(entry); entry.state = emptyPage(); } };
  }, [entry, flowId]);
  const fetchPage = useCallback((cursor?: string | number) => {
    if (entry.busy) return entry.pending;
    entry.busy = true;
    const generation = ++entry.generation;
    const controller = new AbortController(); entry.controller = controller;
    const pending = new Promise<void>(resolve => { entry.finish = resolve; }); entry.pending = pending;
    if (cursor !== undefined) publishPage(entry, { ...entry.state, next: 'loading' });
    const values = tryContext(inputs, tryValues(flowId));
    const effective = triedInputs(inputs, tryValues(flowId));
    const frame = { clock: studioClock(), viewer, localState: { ...values.localState, ...context?.localState }, presentArgs: { ...values.presentArgs, ...context?.presentArgs }, read };
    flowRequest<LiveAnswer>('/native/api/ha/flow-run', { method: 'POST', signal: controller.signal, body: JSON.stringify({ inputs: resolvedServiceInputs(effective, frame), clock: frame.clock, viewer, localState: frame.localState, presentArgs: frame.presentArgs, sources: sourceDependencies(inputs, render?.sources ?? sources), ...(cursor !== undefined ? { cursor } : {}) }) }).then(answer => {
      if (generation !== entry.generation) return;
      const result = evaluatePipeline(effective, answer.response, frame);
      if (result.status !== 'ok' || !Array.isArray(result.output)) throw new Error('The page did not return records.');
      entry.last = Date.now();
      const next = mergePage(cursor === undefined ? emptyPage() : entry.state, inputs, answer.response, result.output);
      publishPage(entry, next); published(flowId, next.records, cursor === undefined ? 'replace' : 'append', !next.next);
    }).catch(() => { if (generation === entry.generation) publishPage(entry, { ...entry.state, next: cursor === undefined ? undefined : 'error', error: cursor === undefined ? 'The page could not be loaded.' : undefined }); }).finally(() => {
      if (generation === entry.generation) {
        entry.busy = false; entry.controller = undefined; entry.refreshing = false;
        entry.finish?.(); entry.finish = undefined; entry.pending = undefined;
      }
    });
    return pending;
  }, [entry, inputs, viewer, flowId, flowRequest, present, local, render?.env, render?.sources, sources]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!enabled) return;
    if (entry.key === key && entry.mode === mode) return;
    const same = entry.identity === identity;
    const localChange = entry.authored === authored && Boolean(entry.key) && entry.key !== key;
    const previous = entry.key?.slice(entry.identity?.length ?? 0);
    const oldLocal = previous?.startsWith('|') ? previous.slice(1) : '{}';
    cancelPage(entry); entry.identity = identity; entry.authored = authored; entry.key = key; entry.mode = mode;
    if (!same) publishPage(entry, emptyPage());
    else if (localChange) publishPage(entry, { ...entry.state, next: undefined });
    if (mode !== 'use') return;
    if (localChange) {
      entry.refreshing = true;
      const delay = localDelay(inputs, oldLocal, local);
      entry.timer = setTimeout(() => { entry.timer = undefined; void fetchPage(); }, delay);
    } else void fetchPage();
  }, [entry, identity, authored, key, fetchPage, mode, enabled]);
  useEffect(() => {
    if (mode !== 'use' || !enabled || inputs.request.type !== 'service-response' || !inputs.refresh?.on.includes('interval') || !inputs.refresh.intervalSeconds) return;
    const serviceRequest = inputs.request;
    let release: (() => void) | undefined, closed = false;
    void flowServices().then(services => {
      if (closed || !services) return;
      const service = services.find(row => row.domain === serviceRequest.domain && row.service === serviceRequest.service);
      if (service?.readOnly !== true || REFUSED_DOMAINS.has(serviceRequest.domain)) return;
      release = foregroundInterval(() => {
        if (entry.busy) return entry.pending;
        if (entry.timer || entry.refreshing) return;
        const last = entry.last;
        return fetchPage()?.then(() => { if (entry.last === last) throw new Error('The page could not be loaded.'); });
      }, inputs.refresh?.intervalSeconds ?? 60, undefined, () => entry.state.pages <= 1, entry.pending, () => entry.last);
    });
    return () => { closed = true; release?.(); };
  }, [inputs, flowServices, mode, entry, fetchPage, enabled]);
  useEffect(() => {
    if (!enabled) return;
    refreshers.set(flowId, () => entry.pending ?? fetchPage() ?? Promise.resolve());
    return () => { if (refreshers.get(flowId)) refreshers.delete(flowId); };
  }, [enabled, flowId, entry, fetchPage]);
  return { ...state, refreshing: entry.refreshing, loadMore: () => { if (!entry.refreshing && entry.state.cursor !== undefined) void fetchPage(entry.state.cursor); } };
}

function schedule(flowId: string, key: string, requestKey: string, inputs: PipelineInputs, viewer: FlowContext['viewer'], context?: Pick<FlowContext, 'localState' | 'presentArgs'>, delay = RUN_DEBOUNCE_MS, sources?: CompositionDocument['dataSources'], read?: FlowContext['read']): Promise<void> | undefined {
  const entry = entryOf(flowId);
  if (entry.lastKey === key) return entry.pending;
  entry.lastKey = key;
  clearTimeout(entry.timer);
  entry.controller?.abort(); entry.finish?.();
  const sequence = ++entry.sequence;
  const pending = new Promise<void>(resolve => { entry.finish = resolve; }); entry.pending = pending;
  publish(entry, { ...entry.state, running: true });
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    const controller = new AbortController(); entry.controller = controller;
    const values = tryContext(inputs, tryValues(flowId));
    const frame = { clock: studioClock(), viewer, localState: { ...values.localState, ...context?.localState }, presentArgs: { ...values.presentArgs, ...context?.presentArgs }, read };
    request<LiveAnswer & { source: 'live'; output: Json }>('/native/api/ha/flow-run', { method: 'POST', signal: controller.signal, body: JSON.stringify({ inputs: resolvedServiceInputs(inputs, frame), clock: frame.clock, ...(viewer ? { viewer } : {}), localState: frame.localState, presentArgs: frame.presentArgs, sources: sourceDependencies(inputs, sources) }) })
      .then(answer => { if (entry.sequence === sequence) { entry.last = Date.now(); publish(entry, { answer: { response: answer.response, at: answer.at, items: answer.items, trimmed: answer.trimmed }, requestKey, running: false }); const output = evaluatePipeline(inputs, answer.response, { clock: studioClock(), viewer, localState: context?.localState, presentArgs: context?.presentArgs, read }); if (output.status === 'ok' && Array.isArray(output.output)) published(flowId, output.output, 'replace', true); } })
      .catch((error: unknown) => {
        if (entry.sequence !== sequence) return;
        publish(entry, { ...entry.state, error: error instanceof ApiError ? error.message : "The Studio couldn't reach its server.", running: false });
      })
      .finally(() => {
        if (entry.sequence !== sequence) return;
        entry.controller = undefined; entry.finish?.(); entry.finish = undefined; entry.pending = undefined;
      });
  }, delay);
  return pending;
}

/**
 * The live run of a flow. Quiet (no answer, not running) when Home Assistant is not connected or the flow needs no server, so Paste a Sample
 * and demo data stay as they were.
 */
export function useLiveRun(flowId: string, inputs: PipelineInputs | undefined, context?: Pick<FlowContext, 'localState' | 'presentArgs'> & { disabled?: boolean; loadedPages?: number }): LiveRun {
  const { house, connected, live, sources } = useWorkspaceData();
  const mode = useContext(RenderCtx)?.mode;
  const values = useSyncExternalStore(subscribeTryValues, () => JSON.stringify(tryValues(flowId)));
  const registry = useSyncExternalStore(subscribeRegistry, registryData);
  const previous = useRef<{ key: string; present: string; local: string } | undefined>(undefined);
  const render = useContext(RenderCtx);
  const watch = inputs ? watchedEntities(inputs) : [];
  const watching = watch.join(',');
  // The house's map is mutated in place, so its identity never says an entity changed: listen to the store for the entities this flow reads.
  const subscribeHouse = useCallback((listener: () => void) => live ? live.subscribe(keys => { if (keys.includes(READY_KEY) || keys.includes(REGISTRY_KEY) || keys.some(id => watch.includes(id))) listener(); }) : () => {}, [live, watching]); // eslint-disable-line react-hooks/exhaustive-deps
  const versions = useSyncExternalStore(subscribeHouse, () => live ? `${live.ready}|${live.versionOf(REGISTRY_KEY)}|${watch.map(id => live.versionOf(id)).join(',')}` : '');
  const ready = live ? live.ready : connected;
  const registryTick = live?.versionOf(REGISTRY_KEY) ?? 0;
  useEffect(() => { if (ready && inputs?.request.type === 'entities' && inputs.request.selector) void loadRegistry(registryTick > 0).catch(() => {}); }, [ready, inputs?.request, registryTick]);
  if (inputs?.request.type === 'entities' && inputs.request.selector && registry) selectorMembership(inputs, registry, [...house?.states?.keys() ?? [], ...registry.entities.map(entity => entity.entityId)]);
  const eligible = Boolean(inputs && ready && needsServer(inputs) && !context?.disabled);
  const present = JSON.stringify(context?.presentArgs ?? {}), local = JSON.stringify(context?.localState ?? {});
  const requestKey = inputs ? `${requestKeyOf(inputs)}|${values}|${present}|${local}` : '';
  const signature = !eligible || !inputs ? '' : live ? versions : JSON.stringify(watch.map(id => house?.states?.get(id) ?? null));
  const key = `${requestKey}|${signature}`;
  const viewer = house?.viewer;
  const read = (id: string, path: string[]): Json | undefined => {
    const environment = render?.env ?? (house && sources ? createEnvironment({ dataSources: sources }, house, emptyOverlay, undefined, studioClock(), context?.presentArgs) : undefined);
    const found = environment?.read(id, path); return found?.status === 'value' ? found.value : undefined;
  };
  useEffect(() => {
    const entry = entryOf(flowId); entry.consumers++;
    return () => { entry.consumers--; if (!entry.consumers) release(entry); };
  }, [flowId]);
  useEffect(() => {
    if (!eligible || !inputs) { const entry = entries.get(flowId); if (entry) cancel(entry); return; }
    const old = previous.current;
    const changedLocally = old && old.key === requestKeyOf(inputs) && old.present === present && old['local'] !== local;
    const delay = mode !== 'use' ? RUN_DEBOUNCE_MS : changedLocally ? localDelay(inputs, old['local'], local) : 0;
    previous.current = { key: requestKeyOf(inputs), present, local };
    schedule(flowId, key, requestKey, triedInputs(inputs, tryValues(flowId)), viewer, context, delay, render?.sources ?? sources, read);
  }, [flowId, key, eligible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!eligible || !inputs) return;
    refreshers.set(flowId, () => {
      const entry = entryOf(flowId);
      if (entry.pending) return entry.pending;
      entry.lastKey = undefined;
      return schedule(flowId, key, requestKey, triedInputs(inputs, tryValues(flowId)), viewer, context, 0, render?.sources ?? sources, read) ?? Promise.resolve();
    });
    return () => { refreshers.delete(flowId); };
  }, [eligible, flowId, key, requestKey, inputs, viewer, context, sources, render?.sources]);
  const entry = entryOf(flowId);
  const state = useSyncExternalStore(listener => { entry.listeners.add(listener); return () => { entry.listeners.delete(listener); }; }, () => entry.state);
  useEffect(() => {
    if (mode !== 'use' || !inputs || !eligible || inputs.request.type !== 'service-response' || inputs.request.paging || !inputs.refresh?.on.includes('interval') || !inputs.refresh.intervalSeconds) return;
    const serviceRequest = inputs.request;
    let release: (() => void) | undefined, closed = false;
    void loadServices().then(services => {
      if (closed || !services || inputs.request.type !== 'service-response') return;
      const service = services.find(row => row.domain === serviceRequest.domain && row.service === serviceRequest.service);
      if (service?.readOnly !== true || REFUSED_DOMAINS.has(serviceRequest.domain)) return;
      release = foregroundInterval(() => {
        const entry = entryOf(flowId);
        if (entry.state.running) return entry.pending;
        entry.lastKey = undefined;
        const last = entry.last;
        return schedule(flowId, key, requestKey, triedInputs(inputs, tryValues(flowId)), viewer, context, 0, render?.sources ?? sources, read)?.then(() => { if (entry.last === last) throw new Error('The flow could not be loaded.'); });
      }, inputs.refresh?.intervalSeconds ?? 60, undefined, () => (context?.loadedPages ?? 1) <= 1, entryOf(flowId).pending, () => entryOf(flowId).last);
    });
    return () => { closed = true; release?.(); };
  }, [inputs, eligible, flowId, key, requestKey, viewer, mode, context?.loadedPages]);
  if (!eligible) return idle;
  return { answer: state.answer, error: state.error, running: state.running };
}

/** Foreground interval: never overlaps and only starts once the service is proven read-only. */
export function foregroundInterval(run: () => void | Promise<unknown>, seconds: number, host: { now: () => number; visible: () => boolean; listen: (callback: () => void) => () => void; schedule: (callback: () => void, ms: number) => () => void } = {
  now: () => Date.now(), visible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
  listen: callback => { document.addEventListener('visibilitychange', callback); return () => document.removeEventListener('visibilitychange', callback); },
  schedule: (callback, ms) => { const id = setTimeout(callback, ms); return () => clearTimeout(id); },
}, allowed: () => boolean = () => true, initial?: Promise<unknown>, lastSuccess?: () => number | undefined) {
  let cancel: (() => void) | undefined, last = lastSuccess?.() ?? host.now(), next = host.now(), active = host.visible(), closed = false, running = false, waiting = Boolean(initial);
  const settle = (success = true) => {
    running = false;
    if (success) last = host.now();
    next = host.now(); schedule();
  };
  const invoke = () => {
    if (closed || !active || running || waiting) return;
    if (!allowed()) { next = host.now(); schedule(); return; }
    running = true;
    const result = run();
    if (result && typeof result.then === 'function') void result.then(() => settle(), () => settle(false)); else settle();
  };
  const schedule = () => {
    cancel?.();
    if (closed || !active || running || waiting) return;
    const remaining = Math.max(0, Math.max(15, seconds) * 1000 - (host.now() - next));
    cancel = host.schedule(invoke, remaining);
  };
  const visibility = () => {
    const visible = host.visible();
    if (visible === active) return;
    active = visible; cancel?.();
    if (visible && host.now() - last >= Math.max(15, seconds) * 1000) invoke();
    else if (visible) schedule();
  };
  const release = host.listen(visibility);
  if (initial) void initial.then(() => { waiting = false; last = lastSuccess?.() ?? last; next = host.now(); schedule(); }, () => { waiting = false; next = host.now(); schedule(); });
  schedule();
  return () => { closed = true; cancel?.(); release(); };
}
