import type { Express } from 'express';
import { z } from 'zod/v4';
import type { Json } from '../src/shared/types';
import { entityRows, entityRowsFor, evaluatePipeline, pipelineInputsSchema, resolveRequest, resolveServiceCall, selectRegistry, selectorValues, type FlowContext, type PipelineInputs } from '../src/shared/composition/pipeline';
import { HubRequestError, type LiveEntityHub } from './ha-live';
import { HttpError } from './store';
import { REFUSED_DOMAINS } from '../src/shared/composition/form-flow-services';
import { command, type Transport } from './ha-publication';
import { brokerRequest, brokerResult, mapBrokerError } from './http-connections';
import { resolveHttpParams } from '../src/shared/composition/pipeline/evaluate';
import { validZone } from '../src/shared/composition/zoned-time';
import { compositionDocumentSchema, type CompositionDocument } from '../src/shared/composition/schema';
import { evaluateOperand, valueAt, type ReadResult } from '../src/shared/composition/evaluator';
export { REFUSED_DOMAINS } from '../src/shared/composition/form-flow-services';

/**
 * Runs a draft Data Flow against live Home Assistant, for the Studio's Data tab. Read only, by construction:
 * - a service runs only when Home Assistant itself describes it as answering with data and nothing else (`response.optional === false`), and never
 *   from {@link REFUSED_DOMAINS}; any other service is refused before a call is made;
 * - entities and attributes come from the live hub's cache, and a service call goes over the hub's one connection: no second socket, no REST, no polling;
 * - one run has a timeout (the flow's own, 1 to 30 seconds), lists are cut to {@link FLOW_RUN_LIMITS.listItems} items, the answer to
 *   {@link FLOW_RUN_LIMITS.responseBytes}, and at most {@link FLOW_RUN_LIMITS.concurrent} runs are in flight;
 * - the token and Home Assistant's own error text never leave: a failure is one of the sentences below.
 */
export const FLOW_RUN_LIMITS = { concurrent: 3, listItems: 200, responseBytes: 512 * 1024, servicesTtlMs: 60_000, connectMs: 8000 } as const;
/** Domains whose services answer with data but also act (a voice command runs an intent), so no run may call them. */
const clockSchema = z.strictObject({ now: z.string().max(40), utcOffsetMinutes: z.number().int().min(-1440).max(1440), timeZone: z.string().max(128) });
const viewerSchema = z.strictObject({ userId: z.string().max(128).optional(), isAdmin: z.boolean().optional(), personEntityId: z.string().max(160).optional(), name: z.string().optional() });
/** The body of a run: the draft flow's inputs, and the clock and viewer its operands read (the browser's own, else the server's). */
export const flowRunBodySchema = z.strictObject({ inputs: pipelineInputsSchema, clock: clockSchema.optional(), viewer: viewerSchema.optional(), localState: z.record(z.string(),z.json()).optional(), presentArgs: z.record(z.string(),z.json()).optional(), sources: compositionDocumentSchema.shape.dataSources.optional(), cursor: z.union([z.string().max(2000),z.number().finite()]).optional() });
export const serviceRunBodySchema = z.strictObject({
  service: z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/),
  target: z.record(z.string(), z.json()).optional(), data: z.record(z.string(), z.json()),
});

/** What a successful run gives the page. */
export interface FlowRunAnswer {
  source: 'live';
  at: string;
  /** What the request returned (cut to the limits): the page runs its own steps on it, so the outline can show each step's result. */
  response: Json;
  /** What the flow gives, run on the server with the same evaluator. */
  output: Json;
  /** The number of rows, when the flow gives a list. */
  items?: number;
  /** True when a list in the answer was cut to the item limit. */
  trimmed?: boolean;
}

const fail = (status: number, code: string, message: string) => new HttpError(status, message, { code });
const FAILURES = {
  offline: () => fail(503, 'not-connected', "Home Assistant isn't connected."),
  dropped: () => fail(503, 'dropped', "Home Assistant's connection dropped. Try again."),
  refused: () => fail(502, 'refused', "Home Assistant couldn't run that. Check what the flow asks for."),
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Cuts every list to `limit` items; says whether it cut any. */
export function cutLists(value: Json, limit: number): { value: Json; cut: boolean } {
  let cut = false;
  const walk = (item: Json): Json => {
    if (Array.isArray(item)) { if (item.length > limit) cut = true; return item.slice(0, limit).map(walk); }
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, inner]) => [key, walk(inner)]));
    return item;
  };
  return { value: walk(value), cut };
}

/** Whether Home Assistant's description of a service says it only answers with data. */
export function readsOnly(domain: string, service: string, services: unknown): 'reads' | 'changes' | 'unknown' {
  const entry = isRecord(services) && isRecord(services[domain]) ? (services[domain] as Record<string, unknown>)[service] : undefined;
  if (!isRecord(entry)) return 'unknown';
  if (REFUSED_DOMAINS.has(domain)) return 'changes';
  return isRecord(entry.response) && entry.response.optional === false ? 'reads' : 'changes';
}

/** One server's runner: holds the cached service list and the count of runs in flight. */
export class FlowRunner {
  private inFlight = 0;
  private services?: { at: number; value: Promise<unknown> };
  constructor(private readonly hub: LiveEntityHub | undefined, private readonly credentials: readonly string[] = [], private readonly now: () => Date = () => new Date(), private readonly transport?: Transport) {}

  /** Runs a flow. Throws an `HttpError` whose message is the flow's own words. */
  async run(body: unknown): Promise<FlowRunAnswer> {
    const parsed = flowRunBodySchema.safeParse(body);
    if (!parsed.success) throw fail(422, 'unfinished', "This flow isn't finished, so it can't run yet.");
    if (this.inFlight >= FLOW_RUN_LIMITS.concurrent) throw fail(429, 'busy', 'Home Assistant is already answering other runs. Try again in a moment.');
    this.inFlight += 1;
    try { return await this.runOne(parsed.data.inputs, parsed.data.clock, parsed.data.viewer, parsed.data.localState, parsed.data.presentArgs, parsed.data.cursor, parsed.data.sources); }
    finally { this.inFlight -= 1; }
  }

  /** Runs one response-only service for a form-flow preview. The existing read-only decision is made before Home Assistant is called. */
  async sample(body: unknown): Promise<{ source: 'live'; response: Json }> {
    const parsed = serviceRunBodySchema.safeParse(body);
    if (!parsed.success) throw fail(422, 'unfinished', "This form operation isn't finished, so it can't run yet.");
    if (this.inFlight >= FLOW_RUN_LIMITS.concurrent)
      throw fail(429, 'busy', 'Home Assistant is already answering other runs. Try again in a moment.');
    this.inFlight += 1;
    try {
      const separator = parsed.data.service.indexOf('.');
      const domain = parsed.data.service.slice(0, separator), service = parsed.data.service.slice(separator + 1);
      const answer = await this.call(domain, service, parsed.data.target ?? {}, parsed.data.data, 30);
      const cut = cutLists(answer as Json, FLOW_RUN_LIMITS.listItems).value;
      const text = JSON.stringify(cut);
      if (text.length > FLOW_RUN_LIMITS.responseBytes) throw fail(422, 'too-big', "Home Assistant's answer is too big for a preview. Paste a sample instead.");
      if (this.credentials.some(credential => credential && text.includes(credential))) throw fail(502, 'refused', "Home Assistant couldn't run that. Paste a sample instead.");
      return { source: 'live', response: cut };
    } finally { this.inFlight -= 1; }
  }

  private async runOne(inputs: PipelineInputs, clock: FlowContext['clock'] | undefined, viewer: FlowContext['viewer'], localState?: FlowContext['localState'], presentArgs?: FlowContext['presentArgs'], cursor?: string | number, sources?: CompositionDocument['dataSources']): Promise<FlowRunAnswer> {
    const date = this.now();
    const context: FlowContext = { clock: clock ?? { now: new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19), utcOffsetMinutes: -date.getTimezoneOffset(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }, viewer, localState, presentArgs };
    const resolving = new Set<string>();
    context.read = (id, path) => {
      if (resolving.has(id)) return undefined;
      resolving.add(id);
      try {
        const source = sources?.find(item => item.id === id);
        if (!source) return undefined;
        if (source.kind === 'ha-entity') {
          const env = { flow: true, clock: context.clock, viewer, localState, presentArgs, read: (sourceId: string, at: string[]): ReadResult => { const value = context.read?.(sourceId, at); return value === undefined ? { status: 'unavailable' } : { status: 'value', value }; } };
          const found = evaluateOperand(source.entityId, env);
          if (found.status !== 'value' || typeof found.value !== 'string') return undefined;
          const entity = this.hub ? this.held(this.hub, found.value) : undefined;
          if (path.length === 1 && path[0] === 'entityId') return found.value;
          if (path.length === 1 && path[0] === 'state') return entity?.state;
          if (path[0] === 'attributes') return valueAt(entity?.attributes, path.slice(1));
          return undefined;
        }
        if (source.kind === 'model' && source.model === 'pipeline@1' && (source.inputs.request.type === 'none' || source.inputs.request.type === 'entity-attribute' || source.inputs.request.type === 'entities')) {
          const request = resolveRequest(source.inputs, context);
          const response = request.type === 'none' ? null : request.type === 'entity-attribute' && request.entityId.type === 'literal' && typeof request.entityId.value === 'string'
            ? valueAt(this.hub ? this.held(this.hub, request.entityId.value)?.attributes : undefined, request.path) : request.type === 'entities' ? entityRows(request, id => this.hub ? this.held(this.hub, id) : undefined) : undefined;
          if (response === undefined) return undefined;
          const run = evaluatePipeline(source.inputs, response, context);
          return run.status === 'ok' ? valueAt(source.inputs.output.kind === 'scalar' ? { value: run.output } : run.output, path) : undefined;
        }
        return undefined;
      } finally { resolving.delete(id); }
    };
    if (inputs.clock?.zone === 'home') {
      const unavailable = () => fail(503, 'unavailable', "Home Assistant's home time zone is unavailable.");
      if (!this.hub) throw unavailable();
      let home: string | undefined;
      try { home = await this.hub.homeTimeZone(); } catch { throw unavailable(); }
      if (!home || !validZone(home)) throw unavailable();
      context.clock = { ...context.clock, timeZone: home };
    }
    const fetched = await this.fetch(inputs, context, cursor);
    const { value: response, cut } = cutLists(fetched, FLOW_RUN_LIMITS.listItems);
    const text = JSON.stringify(response);
    if (text.length > FLOW_RUN_LIMITS.responseBytes) throw fail(422, 'too-big', "Home Assistant's answer is too big to draw here. Add a Limit step in Home Assistant or narrow the request.");
    if (this.credentials.some(credential => credential && text.includes(credential))) throw fail(502, 'refused', "Home Assistant couldn't run that. Check what the flow asks for.");
    const result = evaluatePipeline(inputs, response, context);
    if (result.status !== 'ok') throw fail(422, 'over-budget', 'This flow does more work than one run allows. Add a Limit step early.');
    return { source: 'live', at: date.toISOString(), response, output: result.output, ...(Array.isArray(result.output) ? { items: result.output.length } : {}), ...(cut ? { trimmed: true } : {}) };
  }

  /** The request's answer from Home Assistant, as the steps expect it. */
  private async fetch(inputs: PipelineInputs, context: FlowContext, cursor?: string | number): Promise<Json> {
    const request = resolveRequest(inputs, context);
    if (request.type === 'none') return null;
    if (request.type === 'http-request') {
      if (!this.transport) throw FAILURES.offline();
      const list = await command(this.transport, 'requests/list', {}, AbortSignal.timeout(request.timeoutSeconds * 1000), 'fenton_home/requests/list', mapBrokerError);
      const entries = z.strictObject({ revision: z.number(), requests: z.array(brokerRequest.extend({ published: z.boolean() })) }).safeParse(list);
      const definition = entries.success ? entries.data.requests.find(item => item.id === request.requestId) : undefined;
      if (!definition || definition.method !== 'GET' || definition.responseType === 'binary') throw fail(422, 'can-change-things', 'Only GET requests that do not return binary data may run in a Data Flow.');
      const params = resolveHttpParams(inputs, context);
      if (!params) throw fail(422, 'over-budget', 'This flow does more work than one run allows.');
      const answer = await command(this.transport, 'request/test', { requestId: request.requestId, params }, AbortSignal.timeout(request.timeoutSeconds * 1000), 'fenton_home/request/test', mapBrokerError);
      const parsed = brokerResult.safeParse(answer);
      if (!parsed.success || parsed.data.image || (parsed.data.contentType && !/^(application\/(?:[\w.-]+\+)?json|text\/plain)(?:;|$)/i.test(parsed.data.contentType)) || parsed.data.body === undefined) throw fail(422, 'unsupported-content', 'This request must return JSON or text and cannot be binary.');
      return parsed.data.body;
    }
    if (request.type === 'entities') {
      const hub = await this.ready();
        if (!request.selector) return entityRows(request, id => this.held(hub, id));
        const selector = selectorValues(request.selector);
        if (!selector) return [];
        const registry = await hub.registrySnapshot(this.credentials);
        const ids = [...hub.cache.ids(), ...registry.entities.map(entity => entity.entityId)];
        return entityRowsFor(request, selectRegistry(selector, registry, ids).ids, id => this.held(hub, id));
    }
    if (request.type === 'entity-attribute') {
      const hub = await this.ready();
      const id = request.entityId.type === 'literal' ? request.entityId.value : undefined;
      if (typeof id !== 'string') throw fail(422,'no-entity','Home Assistant has no entity for this flow.');
      const entity = this.held(hub, id);
      if (!entity) throw fail(422, 'no-entity', `Home Assistant has no ${id}.`);
      const found = request.path.reduce<Json | undefined>((at, key) => isRecord(at) ? (at as { [key: string]: Json })[key] : undefined, entity.attributes);
      if (found === undefined) throw fail(422, 'no-attribute', `${id} has no ${request.path.join(' > ')}.`);
      return found;
    }
    if (request.type === 'ha-subscription') {
      const entityId = request.entityId.type === 'literal' ? request.entityId.value : undefined;
      if (typeof entityId !== 'string' || !/^[a-z][a-z0-9_]*\.[a-z0-9_]+$/.test(entityId) || !entityId.startsWith(`${request.kind === 'todo-items' ? 'todo' : 'weather'}.`)) throw fail(422,'no-entity','Home Assistant has no entity for this flow.');
      const answer = request.kind === 'todo-items'
        ? await this.call('todo', 'get_items', { entity_id: entityId }, {}, 10)
        : await this.call('weather', 'get_forecasts', { entity_id: entityId }, { type: request.forecastType }, 10);
      const own = isRecord(answer) && isRecord(answer[entityId]) ? answer[entityId] as Record<string, Json> : undefined;
      if (!own) throw fail(422, 'no-entity', `Home Assistant has no ${entityId}.`);
      return request.kind === 'todo-items' ? { items: Array.isArray(own.items) ? own.items : [] } : { type: request.forecastType, forecast: Array.isArray(own.forecast) ? own.forecast : [] };
    }
    const call = resolveServiceCall(inputs, context);
    if (!call) throw fail(422, 'over-budget', 'This flow does more work than one run allows. Add a Limit step early.');
    if (cursor !== undefined && request.paging) call.data[request.paging.cursorField] = cursor;
    return await this.call(call.domain, call.service, call.target, call.data, request.timeoutSeconds) as Json;
  }

  private held(hub: LiveEntityHub, id: string): { state: string; attributes: { [key: string]: Json } } | undefined {
    const raw = hub.cache.get(id);
    return raw ? { state: raw.state, attributes: raw.attributes as { [key: string]: Json } } : undefined;
  }

  /** The hub, once it holds Home Assistant's states. */
  private async ready(): Promise<LiveEntityHub> {
    const hub = this.hub;
    if (!hub) throw FAILURES.offline();
    if (hub.hasStates) return hub;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { release(); reject(FAILURES.offline()); }, FLOW_RUN_LIMITS.connectMs);
      const release = hub.subscribe(event => { if (event.type === 'changed' || (event.type === 'status' && event.connected && hub.hasStates)) { clearTimeout(timer); release(); resolve(); } });
    });
    return hub;
  }

  private describe(hub: LiveEntityHub): Promise<unknown> {
    const now = Date.now();
    if (!this.services || now - this.services.at > FLOW_RUN_LIMITS.servicesTtlMs) {
      const value = hub.request({ type: 'get_services' }, FLOW_RUN_LIMITS.connectMs);
      this.services = { at: now, value };
      value.catch(() => { if (this.services?.value === value) this.services = undefined; });
    }
    return this.services.value;
  }

  /** One read-only service call with a response. Refuses before calling when Home Assistant does not describe the service as only returning data. */
  private async call(domain: string, service: string, target: Record<string, Json>, data: Record<string, Json>, seconds: number): Promise<unknown> {
    const hub = this.hub;
    if (!hub) throw FAILURES.offline();
    try {
      const kind = readsOnly(domain, service, await this.describe(hub));
      if (kind === 'unknown') throw fail(422, 'unknown-service', `Home Assistant has no ${domain}.${service}.`);
      if (kind === 'changes') throw fail(422, 'can-change-things', `${domain}.${service} can change things in your home, so the Studio won't run it. Paste a sample of its answer instead.`);
      const result = await hub.request({ type: 'call_service', domain, service, service_data: data, ...(Object.keys(target).length ? { target } : {}), return_response: true }, seconds * 1000);
      return isRecord(result) && 'response' in result ? result.response : null;
    } catch (error) {
      if (error instanceof HubRequestError) {
        if (error.reason === 'timeout') throw fail(504, 'timeout', `Home Assistant didn't answer in ${seconds} seconds.`);
        throw FAILURES[error.reason]();
      }
      throw error;
    }
  }
}

/** Adds `POST /native/api/ha/flow-run`. The route sits behind the Studio's sign-in: nothing here checks it again. */
export function registerFlowRun(app: Express, hub: LiveEntityHub | undefined, credentials: readonly string[], transport?: Transport): FlowRunner {
  const runner = new FlowRunner(hub, credentials, undefined, transport);
  app.post('/native/api/ha/flow-run', async (req, res) => { res.json(await runner.run(req.body)); });
  app.post('/api/form-flow/sample', async (req, res) => { res.json(await runner.sample(req.body)); });
  return runner;
}
