import type { Json } from '../../types';
import { localSample } from '../../http-preview';
import { ANY, BOOLEAN, NUMBER, STRING, arrayOf, merge, objectOf, orNull, text, type Shape } from './shape';
import type { PipelineRequest } from './schema';

/**
 * What each live subscription pushes, as shapes. The list of kinds is closed because the app holds every subscription on its one Home
 * Assistant connection (resubscribing on reconnect, keeping the last answer), and a layout must not be able to send any other websocket command.
 * Both commands were read in Home Assistant core: `todo/item/subscribe` (`homeassistant/components/todo/__init__.py`) pushes `{items: [...]}` on
 * subscribe and on every change; `weather/subscribe_forecast` (`components/weather/websocket_api.py`) pushes `{type, forecast}`.
 */
export const subscriptionCommands = {
  'todo-items': 'todo/item/subscribe',
  'weather-forecast': 'weather/subscribe_forecast',
} as const;
/** The entity domain each subscription kind takes. */
export const subscriptionDomains = { 'todo-items': 'todo', 'weather-forecast': 'weather' } as const;

const optionalText = orNull(STRING);
/** The shape of one to-do item as Home Assistant serializes it. `due` is a date or a date and time. */
export const todoItemShape: Shape = objectOf({
  uid: STRING, summary: STRING, status: { kind: 'string', enum: ['completed', 'needs_action'] },
  due: orNull(merge(text('date'), text('date-time'))), description: optionalText,
}, ['due', 'description']);
const optionalNumber = orNull(NUMBER);
/** The shape of one forecast entry. Every field but `datetime` is optional: a provider fills what it has. */
export const forecastEntryShape: Shape = objectOf({
  datetime: text('date-time'), condition: optionalText, temperature: optionalNumber, templow: optionalNumber, apparent_temperature: optionalNumber,
  dew_point: optionalNumber, precipitation: optionalNumber, precipitation_probability: optionalNumber, humidity: optionalNumber, pressure: optionalNumber,
  cloud_coverage: optionalNumber, uv_index: optionalNumber, wind_speed: optionalNumber, wind_gust_speed: optionalNumber,
  wind_bearing: orNull(merge(NUMBER, STRING)), is_daytime: orNull(BOOLEAN),
}, ['condition', 'temperature', 'templow', 'apparent_temperature', 'dew_point', 'precipitation', 'precipitation_probability', 'humidity', 'pressure',
  'cloud_coverage', 'uv_index', 'wind_speed', 'wind_gust_speed', 'wind_bearing', 'is_daytime']);

/** The shape of the data the request hands the first step. */
export function requestShape(request: PipelineRequest): Shape {
  if (request.type === 'entities') {
    return arrayOf(objectOf({ entityId: text('entity-id'), state: STRING, ...Object.fromEntries(request.attributes.map(name => [name, ANY])) }));
  }
  // The value of a `none` request is typed by the compiler, which has the scope.
  if (request.type === 'none') return ANY;
  if (request.type !== 'ha-subscription') return request.responseShape;
  if (request.kind === 'todo-items') return objectOf({ items: arrayOf(todoItemShape) });
  return objectOf({ type: { kind: 'string', enum: ['daily', 'hourly', 'twice_daily'] }, forecast: arrayOf(forecastEntryShape) });
}

/** What the app holds about one entity. */
export interface HeldEntity { state: string; attributes: { [key: string]: Json } }
export interface RegistryEntity { entityId: string; areaId?: string; labels?: string[]; hidden?: boolean; disabled?: boolean }
export interface RegistrySnapshot { areas: { id: string; name: string }[]; labels: { id: string; name: string }[]; entities: RegistryEntity[]; revision: number; homeTimeZone?: string }
export interface ResolvedSelector { domain?: string[]; areaId?: string[]; labelId?: string[]; includeHidden?: boolean; includeDisabled?: boolean; limit?: number }
export function selectorValues(selector: Extract<PipelineRequest, { type: 'entities' }>['selector']): ResolvedSelector | undefined {
  if (!selector) return undefined;
  const values = (facet: typeof selector.domain): string[] | undefined => {
    const items = Array.isArray(facet) ? facet : facet ? [facet] : undefined;
    if (!items) return undefined;
    return items.flatMap(item => item.type === 'literal' && typeof item.value === 'string' ? [item.value] : []);
  };
  return { domain: values(selector.domain), areaId: values(selector.areaId), labelId: values(selector.labelId), includeHidden: selector.includeHidden, includeDisabled: selector.includeDisabled, limit: selector.limit };
}
export function selectRegistry(selector: ResolvedSelector, registry: RegistrySnapshot, entityIds: Iterable<string>): { ids: string[]; truncated: boolean } {
  const byId = new Map(registry.entities.map(entity => [entity.entityId, entity]));
  const facet = (values: string[] | undefined, candidates: string[]) => values === undefined || values.some(value => candidates.includes(value));
  const ids = [...new Set(entityIds)].filter(id => {
    const entity = byId.get(id);
    if (entity?.hidden && !selector.includeHidden || entity?.disabled && !selector.includeDisabled) return false;
    if (selector.domain !== undefined && !facet(selector.domain, [id.split('.')[0]])) return false;
    if (selector.areaId !== undefined && (!entity?.areaId || !facet(selector.areaId, [entity.areaId]))) return false;
    if (selector.labelId !== undefined && !facet(selector.labelId, entity?.labels ?? [])) return false;
    return true;
  }).sort();
  const limit = selector.limit ?? 100;
  return { ids: ids.slice(0, limit), truncated: ids.length > limit };
}
/**
 * The answer of a request that needs no server, from what is held: `null` for `none`, the rows of `entities`, or an entity's attribute. `undefined` for a
 * service or a live list, and for an attribute that is not held. Studio HTTP requests read their saved local preview sample.
 */
export function heldResponse(request: PipelineRequest, held: (entityId: string) => HeldEntity | undefined): Json | undefined {
  if (request.type === 'none') return null;
  if (request.type === 'entities') return entityRows(request, held);
  if (request.type === 'http-request') return localSample(request.requestId);
  if (request.type === 'ha-subscription' && request.kind === 'todo-items' && request.entityId.type === 'literal' && typeof request.entityId.value === 'string') {
    const items = held(request.entityId.value)?.attributes.items;
    return Array.isArray(items) ? { items } : undefined;
  }
  if (request.type !== 'entity-attribute') return undefined;
  const id = request.entityId.type === 'literal' ? request.entityId.value : undefined;
  return request.path.reduce<Json | undefined>((at, key) => at && typeof at === 'object' && !Array.isArray(at) ? at[key] : undefined, typeof id === 'string' ? held(id)?.attributes : undefined);
}
/**
 * The answer of an `entities` request: one row per listed entity in the order listed, `{entityId, state, ...attributes}`. An entity the app does not
 * hold gives state "unavailable"; an attribute it lacks is `null`. A name that is `entityId` or `state` is the compiler's to refuse.
 */
export function entityRows(request: Extract<PipelineRequest, { type: 'entities' }>, held: (entityId: string) => HeldEntity | undefined): Json[] {
  return entityRowsFor(request, (request.entityIds ?? []).flatMap(entry => {
    const entityId = entry.type === 'literal' && typeof entry.value === 'string' ? entry.value : undefined;
    return entityId ? [entityId] : [];
  }), held);
}
export function entityRowsFor(request: Extract<PipelineRequest, { type: 'entities' }>, ids: string[], held: (entityId: string) => HeldEntity | undefined): Json[] {
  return ids.map(entityId => {
    const entity = held(entityId);
    const row: { [key: string]: Json } = { entityId, state: entity?.state ?? 'unavailable' };
    for (const name of request.attributes) if (!(name in row)) row[name] = entity && Object.hasOwn(entity.attributes, name) ? entity.attributes[name] : null;
    return row;
  });
}
