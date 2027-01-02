import type { CompositionDocument, CallService } from '../shared/composition/schema';
import { initialLocalValue, runtimeLocalValue, type RuntimeLocalValue } from '../shared/composition/shell';
import { isWeatherSource, weatherBriefingFields, weatherSummaryFields } from '../shared/composition/model-reads';
import { heldEntity, type NativeCurrentUser, type NativeState } from '../shared/native-state';
import type { Clock } from '../shared/composition/pipeline/dates';
import { evaluatePipeline, heldResponse, resolveRequest, type PipelineInputs } from '../shared/composition/pipeline';
import { clockInZone } from '../shared/composition/zoned-time';
import { wallClock } from './clock';
import { isDateTimeText } from '../shared/composition/pipeline/dates';
import type { Json } from '../shared/types';
import { projectDevice } from './device-state';
import { projectPanelSource, projectWeatherBriefing, projectWeatherSummary } from './projections-panels';
import {
  isActive as roomIsActive, lightsActive, lightSubtitle, type Group,
} from './room-overview';
import { evaluateOperand, finiteNumber, loading, scalarText, unavailable, value, type Environment, type ReadResult, type Viewer } from './evaluate';
import { revertMs } from '../shared/composition/action-schema';
import type { GenericOptimisticStore } from '../shared/composition/optimistic-store';
import { hsToRgb, rgbToHs } from '../shared/composition/color';

/**
 * Data-source models resolved from house states, for the 2.0 preview. Phase 1 resolves `ha-entity` and `home-status@1`;
 * every other model is `unavailable`, which a node
 * draws as its own `unavailableText`. The text rules follow `RoomFormat` and `ServerUIHomeStatus` in the app; the room and
 * detail sentences are simplified (a state, not the full sentence).
 */

/** The house as the preview sees it: `states` is undefined until the first read arrives. */
export interface House {
  states?: ReadonlyMap<string, NativeState>;
  viewer?: Viewer;
  timeZone?: string;
  houseConfig?: Readonly<Record<string, Json>>;
}
/** Simulated changes laid over the house. A call updates this, never a device. */
export interface Overlay {
  /** Entity fields that replace what the house says, by entity id. */
  entities: Readonly<Record<string, Partial<NativeState>>>;
  /** Scene values written by `set-local`, by local state id. */
  local: Readonly<Record<string, RuntimeLocalValue>>;
  optimistic?: GenericOptimisticStore;
  streams?: Readonly<Record<string, { phase?: string; muted?: boolean; pipActive?: boolean; pipAvailable?: boolean; snapshotState?: string }>>;
}
export const emptyOverlay: Overlay = { entities: {}, local: {} };
export type Phase = 'loading' | 'unavailable' | 'ready';
/** What a source resolves to: a phase and the named fields a `read` may ask for. */
export interface Projection { model: string; phase: Phase; fields: Readonly<Record<string, Json>> }

/** Builds a house from a `/api/native-home` snapshot. */
export function houseFrom(snapshot: {
  states: NativeState[];
  currentUser?: NativeCurrentUser;
  timeZone?: string;
  houseConfig?: { config: Record<string, Json> };
}): House {
  const user = snapshot.currentUser;
  return {
    states: new Map(snapshot.states.map(state => [state.entityId, state])),
    viewer: user ? { userId: user.id, isAdmin: user.isAdmin, personEntityId: user.personEntityId } : undefined,
    timeZone: snapshot.timeZone,
    houseConfig: snapshot.houseConfig?.config,
  };
}

// MARK: Entities

const isDead = (state: string | undefined) => !state || ['unavailable', 'unknown'].includes(state.trim().toLowerCase());
/** The entity as shown: the house's state with the overlay's fields on top. Undefined when the house lacks it. */
export function shownEntity(house: House, overlay: Overlay, entityId: string): NativeState | undefined {
  const base = house.states?.get(entityId), change = overlay.entities[entityId];
  let shown = base && change ? { ...base, ...change } : base ?? (change ? { entityId, state: 'unknown', name: entityId, ...change } : undefined);
  const layers = overlay.optimistic?.entityLayers(entityId) ?? [];
  for (const layer of layers) {
    if (layer.target.type !== 'entity') continue;
    const path = layer.target.path;
    if (path.length === 1 && path[0] === 'state' && typeof layer.value === 'string') shown = { ...(shown ?? { entityId, state: 'unknown', name: entityId }), state: layer.value };
    if (path[0] === 'attributes' && path.length >= 2 && shown) {
      const next = { ...shown.attributes };
      if (path.length === 2) next[path[1]] = layer.value;
      else {
        const put = (value: Json | undefined, parts: string[]): Json => {
          const object = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
          return { ...object, [parts[0]]: parts.length === 1 ? layer.value : put(object[parts[0]], parts.slice(1)) };
        };
        next[path[1]] = put(next[path[1]], path.slice(2));
      }
      shown = { ...shown, attributes: next };
      const field = attributeAliases[path[1]] ?? snake(path[1]);
      if (path.length === 2 && Object.hasOwn(shown, field)) (shown as Record<string, unknown>)[field] = layer.value;
    }
  }
  return shown;
}

const jsonRecord = (value: Json | undefined): Record<string, Json> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;

/** The bound Away sensor's valid, already-available end time, never another sensor or a suggested date. */
export function soloReturnMinute(source: CompositionDocument['dataSources'][number] | undefined,
                                 house: House, overlay: Overlay): string | undefined {
  if (source?.kind !== 'model' || source.model !== 'settings-provider@1' || source.inputs.domain !== 'away') return undefined;
  const bedroom = jsonRecord(house.houseConfig?.bedroom);
  const id = bedroom?.householdAwayEntityId;
  if (typeof id !== 'string' || !id.startsWith('sensor.')) return undefined;
  const status = shownEntity(house, overlay, id);
  if (!status || isDead(status.state) || attributeOf(status, 'mode') !== 'solo_trip') return undefined;
  const end = attributeOf(status, 'ends_at');
  if (typeof end !== 'string' || !isDateTimeText(end.trim())) return undefined;
  return end.trim().slice(0, 16).replace(' ', 'T');
}
const domainOf = (entityId: string) => entityId.split('.')[0];
const titleCase = (text: string) => text.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const snake = (name: string) => name.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
const attributeAliases: Record<string, keyof NativeState> = {
  friendly_name: 'name', unit_of_measurement: 'unit', device_class: 'deviceClass',
};
/** Known projected fields take precedence over the draft-scoped live attribute map. */
export function attributeOf(entity: NativeState, name: string): Json | undefined {
  const field = attributeAliases[name] ?? snake(name);
  // The time of last change is the `last-changed` operand's, never an attribute: the phone reads Home Assistant's attributes, which have none.
  if (field === 'lastChanged') return undefined;
  const found = field !== 'attributes' && Object.hasOwn(entity, field) ? (entity as Record<string, unknown>)[field] : undefined;
  if (found !== undefined) return found as Json;
  if (field !== 'attributes' && Object.hasOwn(entity, field) && entity.attributes && Object.hasOwn(entity.attributes, name)) return entity.attributes[name];
  return entity.attributes && Object.hasOwn(entity.attributes, name) ? entity.attributes[name] : undefined;
}

/** `RoomFormat.compact`: the state a tile line shows. */
export function compactState(entity: NativeState | undefined): string {
  if (!entity || entity.state === 'unavailable') return 'Unavailable';
  if (domainOf(entity.entityId) === 'binary_sensor') return entity.state === 'on' ? 'Active' : 'Clear';
  if (domainOf(entity.entityId) === 'light') return entity.state === 'on' ? 'On' : 'Off';
  return titleCase(entity.state);
}
/** `RoomFormat.isActive`: active when on, open, playing, recording, home, heat or cool. */
export function isActiveState(entity: NativeState | undefined): boolean {
  if (!entity) return false;
  return ['on', 'open', 'playing', 'recording', 'home', 'heat', 'cool'].includes(entity.state);
}

// MARK: Models

type Source = CompositionDocument['dataSources'][number];
type Literal = { type: 'literal'; value: string };
const literal = (operand: Literal | undefined) => operand?.value;
const stateText = (entity: NativeState | undefined) => !entity || isDead(entity.state) ? 'Unavailable' : titleCase(entity.state);
const phaseOf = (house: House, entity: NativeState | undefined): Phase =>
  !house.states ? 'loading' : !entity || isDead(entity.state) ? 'unavailable' : 'ready';
const result = (model: string, phase: Phase, fields: Record<string, Json>): Projection => ({ model, phase, fields });

/** `EntityState.isUnavailable`: only a missing entity and Home Assistant's own two words. A helper that holds the text "Unknown" has an answer. */
const noAnswer = (entity: NativeState | undefined) => !entity || entity.state === 'unavailable' || entity.state === 'unknown';

/**
 * `ServerUIHomeStatus.projectState`: the state, words and activity of a status source. The `room` and `detail` formats are the overview
 * sentences (`RoomOverview.lightSubtitle`, in `room-overview.ts`); `family` is the colour family the overview tile takes.
 */
function homeStatus(source: Extract<Source, { model: 'home-status@1' }>, house: House, overlay: Overlay): Projection {
  const { inputs, labels } = source, read = (id: string) => shownEntity(house, overlay, id);
  const safe = (id: string | undefined) => { const found = id ? read(id) : undefined; return noAnswer(found) ? undefined : found; };
  const family = inputs.projection === 'lights' ? 'lights' : 'neutral';
  const done = (state: string, text: string, phase: Phase, extra: Record<string, Json> = {}, active = false) =>
    result(source.model, phase, { stateText: text, state, isActive: active, phase, family, projection: inputs.projection, format: inputs.format, ...extra });
  if (!house.states) return done('loading', labels.loading, 'loading');
  const ids = inputs.entityIds.map(entry => entry.value);
  if (!ids.length) return done('empty', labels.empty, 'ready');
  const entities = ids.map(read), missing = entities.filter(noAnswer).length;
  if (missing === entities.length) return done('unavailable', labels.unavailable, 'unavailable');
  if (inputs.projection === 'entity') return entities[0] ? done(entities[0].state, entities[0].state, 'ready') : done('unavailable', labels.unavailable, 'unavailable');
  const group: Group = { entityId: inputs.rangeEntityId?.value, items: ids };
  const count = entities.filter(roomIsActive).length;
  const active = inputs.format === 'summary' ? count > 0 : lightsActive(group, safe);
  // A partial set cannot vouch for a house that is off.
  if (missing > 0 && !active) return done('unavailable', labels.unavailable, 'unavailable');
  const text = inputs.format === 'item' ? compactState(entities[0])
    : inputs.format === 'summary' ? active ? `${count}${labels.countSuffix}` : labels.idle : lightSubtitle(group, safe);
  return done(active ? 'active' : 'idle', text, 'ready', { count, total: ids.length, unavailableCount: missing, hasAggregate: Boolean(safe(group.entityId)) }, active);
}

const sourceIndexes = new WeakMap<object, ReadonlyMap<string, Source>>();
/** The sources by id, built once per `dataSources` array: every live node builds its own environment and must not re-index. */
function sourcesById(list: readonly Source[]): ReadonlyMap<string, Source> {
  let found = sourceIndexes.get(list);
  if (!found) { found = new Map(list.map(source => [source.id, source])); sourceIndexes.set(list, found); }
  return found;
}

/** Reads an object field or a list index; a dotted path is also accepted for preview data. */
function flowPath(value: Json | undefined, path: readonly string[]): Json | undefined {
  let at = value;
  for (const segment of path) {
    if (at && typeof at === 'object' && !Array.isArray(at) && Object.hasOwn(at, segment)) { at = at[segment]; continue; }
    for (const key of segment.split('.')) {
      if (Array.isArray(at)) {
        if (!/^(0|[1-9]\d*)$/.test(key) || !Number.isSafeInteger(Number(key))) return undefined;
        at = at[Number(key)];
      } else if (at && typeof at === 'object' && Object.hasOwn(at, key)) at = at[key];
      else return undefined;
    }
  }
  return at;
}

/**
 * Resolves one source against the house. Returns `unavailable` fields for a model phase 1 does not resolve.
 * `entityOf` turns a `ha-entity`/`power-toggle` entity value (a literal or a read) into an entity id.
 */
export function projectSource(source: Source, house: House, overlay: Overlay, entityOf: (entityId: unknown) => string | undefined, sources: ReadonlyMap<string, Source> = new Map()): Projection {
  const entity = (id: string | undefined) => id ? shownEntity(house, overlay, id) : undefined;
  if (source.kind === 'ha-entity') {
    const id = entityOf(source.entityId), found = entity(id);
    return result('ha-entity', phaseOf(house, found), found ? { state: found.state, entityId: found.entityId } : {});
  }
  switch (source.model) {
    case 'stream@1': { const state = overlay.streams?.[source.id]; return result(source.model, 'ready', { phase: state?.phase ?? (house.states ? 'snapshot' : 'loading'), transport: 'none', delayed: false, muted: state?.muted ?? true, pipActive: state?.pipActive ?? false, pipAvailable: state?.pipAvailable ?? false, snapshotState: state?.snapshotState ?? 'idle' }); }
    case 'home-status@1': return homeStatus(source, house, overlay);
    default: return projectDevice(source, sources, id => entity(id), !!house.states) ?? projectPanelSource(source, house, overlay) ?? result(source.model, house.states ? 'unavailable' : 'loading', {});
  }
}

// MARK: Environment

/**
 * An evaluation environment over `document`'s sources, the house and the overlay. A `ha-entity` read of `['state']` gives
 * the state text, `['attributes', name]` an attribute; a model read gives the field it names (`stateText`, `isOn`, `phase`,
 * `isActive` and so on), and a Data Flow of one record or value the field of its answer. A source of a model phase 1 does not resolve reads as unavailable, or loading before the first read.
 */
export function createEnvironment(document: Pick<CompositionDocument, 'dataSources' | 'localState'>, house: House, overlay: Overlay = emptyOverlay, control?: Json, clock?: Clock, presentArgs?: Readonly<Record<string, Json>>): Environment {
  const sources = sourcesById(document.dataSources);
  const resolving = new Set<string>();
  /** The field of a flow's answer (a single value is read at `value`), from the house or a saved HTTP preview sample. */
  const readFlow = (inputs: PipelineInputs, path: string[]): ReadResult => {
    if (!house.states && inputs.request.type !== 'http-request') return loading;
    const host = clock ?? wallClock();
    const flowClock = inputs.clock?.zone === 'home' ? house.timeZone ? clockInZone(host, house.timeZone) : undefined : host;
    if (!flowClock) return house.timeZone ? unavailable : loading;
    const context = { clock: flowClock, viewer: house.viewer, presentArgs, localState: env.localState };
    const response = heldResponse(resolveRequest(inputs, context), id => heldEntity(shownEntity(house, overlay, id)));
    if (response === undefined) return unavailable;
    const run = evaluatePipeline(inputs, response, { ...context, read: (id, at) => { const found = env.read(id, at); return found.status === 'value' ? found.value : undefined; } });
    if (run.status !== 'ok') return unavailable;
    const found = flowPath(inputs.output.kind === 'scalar' ? { value: run.output } : run.output, path);
    return found === undefined || found === null ? unavailable : value(found);
  };
  const localState: Record<string, Json> = {};
  for (const field of document.localState ?? []) localState[field.id] = initialLocalValue(field).value;
  for (const [id, field] of Object.entries(overlay['local'])) localState[id] = field.value;
  const env: Environment = {
    viewer: house.viewer,
    controlValue: control,
    clock,
    presentArgs,
    localState,
    viewerPersonState: () => {
      const id = house.viewer?.personEntityId;
      if (!house.viewer) return loading;
      const found = id ? shownEntity(house, overlay, id) : undefined;
      return found ? value(found.state) : unavailable;
    },
    // The state as Home Assistant reports it, `unknown` and `unavailable` included; only a source with no entity at all is unavailable.
    readRaw(sourceId) { return sources.get(sourceId)?.kind === 'ha-entity' ? env.read(sourceId, ['state']) : unavailable; },
    // When the state last changed (`last-changed`, `sh.entity-time@1`): the entity's own time, which only a live or sampled house carries.
    readChanged(sourceId) {
      if (sources.get(sourceId)?.kind !== 'ha-entity') return unavailable;
      if (!house.states) return loading;
      const id = env.read(sourceId, ['entityId']);
      const found = id.status === 'value' && typeof id.value === 'string' ? shownEntity(house, overlay, id.value) : undefined;
      return found?.lastChanged ? value(found.lastChanged) : unavailable;
    },
    read(sourceId, path) {
      const source = sources.get(sourceId);
      if (!source) return unavailable;
      if (source.kind === 'model' && source.model === 'pipeline@1') return readFlow(source.inputs, path);
      if (isWeatherSource(source) && path.length === 1) {
        const project = Object.hasOwn(weatherBriefingFields, path[0]) ? projectWeatherBriefing
          : Object.hasOwn(weatherSummaryFields, path[0]) ? projectWeatherSummary : undefined;
        if (project) {
          const field = project(source, house, overlay, path[0]);
          return field === undefined ? unavailable : value(field);
        }
      }
      const projection = projectSource(source, house, overlay, entityId => {
        if (!entityId || typeof entityId !== 'object') return undefined;
        const operand = entityId as { type: string; value?: unknown };
        if (operand.type === 'literal') return typeof operand.value === 'string' ? operand.value : undefined;
        if (resolving.has(sourceId)) return undefined;
        resolving.add(sourceId);
        try {
          const resolved = evaluateOperand(operand as never, env);
          return resolved.status === 'value' && typeof resolved.value === 'string' ? resolved.value : undefined;
        } finally { resolving.delete(sourceId); }
      }, sources);
      if (source.kind === 'ha-entity') return readEntity(house, overlay, projection, path);
      if (projection.phase === 'loading' && path[0] !== 'phase'
        && !(source.model === 'home-weather@1' && ['forecastStatus', 'todayRangeText'].includes(path[0]))) return loading;
      const field = path.length === 1 ? projection.fields[path[0]] : undefined;
      return field === undefined ? projection.phase === 'loading' ? loading : unavailable : value(field);
    },
  };
  return env;
}
function readEntity(house: House, overlay: Overlay, projection: Projection, path: string[]): ReadResult {
  if (!house.states) return loading;
  const id = projection.fields.entityId, found = typeof id === 'string' ? shownEntity(house, overlay, id) : undefined;
  if (!found) return unavailable;
  if (path.length === 1 && path[0] === 'state') return value(found.state);
  // The entity's id, for a node that draws more of the entity than its state (a room card's colour family).
  if (path.length === 1 && path[0] === 'entityId') return value(found.entityId);
  if (path[0] !== 'attributes' || path.length < 2) return unavailable;
  let attribute = attributeOf(found, path[1]);
  for (const key of path.slice(2)) attribute = attribute && typeof attribute === 'object' && !Array.isArray(attribute) ? attribute[key] : undefined;
  return attribute === undefined || attribute === null ? unavailable : value(attribute);
}
/** The current value of a local state field: the overlay's write, else its initial value. */
export function localValue(document: Pick<CompositionDocument, 'localState'>, overlay: Overlay, stateId: string): RuntimeLocalValue | undefined {
  const field = document.localState?.find(item => item.id === stateId);
  const layer = overlay.optimistic?.read({ type: 'local', id: stateId });
  if (layer !== undefined) return runtimeLocalValue(layer);
  return overlay.local[stateId] ?? (field ? initialLocalValue(field) : undefined);
}

// MARK: Simulated calls

/** A service call with its operands resolved. */
export interface ResolvedCall { domain: string; service: string; entityIds: string[]; data: Record<string, Json> }
/** Resolves a `call-service` action's target and data against `env`; undefined when an operand is not available. */
export function resolveCall(call: CallService, env: Environment): ResolvedCall | undefined {
  const entityIds: string[] = [];
  if (call.target?.entity_id) {
    const target = evaluateOperand(call.target.entity_id, env);
    if (target.status !== 'value') return undefined;
    entityIds.push(...(Array.isArray(target.value) ? target.value : [target.value]).filter((id): id is string => typeof id === 'string'));
  }
  let data: Record<string, Json> = {};
  if (call.data) {
    const resolved = evaluateOperand(call.data, env);
    if (resolved.status !== 'value') return undefined;
    data = resolved.value as Record<string, Json>;
  }
  return { domain: call.domain, service: call.service, entityIds, data };
}

const alarmStates: Record<string, string> = {
  alarm_disarm: 'disarmed', alarm_arm_home: 'armed_home', alarm_arm_away: 'armed_away', alarm_arm_night: 'armed_night',
};
/** The fields a simulated call changes on one entity, or undefined when the preview does not simulate that call. */
function changeFor(domain: string, service: string, entity: NativeState, data: Record<string, Json>): Partial<NativeState> | undefined {
  const on = entity.state === 'on';
  if (service === 'turn_on' || service === 'turn_off' || service === 'toggle') {
    const next = service === 'toggle' ? !on : service === 'turn_on';
    const change: Partial<NativeState> = { state: next ? 'on' : 'off' };
    const pct = finiteNumber(data.brightness_pct), raw = finiteNumber(data.brightness);
    if (next && (pct !== undefined || raw !== undefined)) change.brightness = pct !== undefined ? Math.round(pct * 255 / 100) : raw;
    if (domain === 'light' && !next) {
      if (entity.state === 'off' && !entity.brightness && !entity.rgbColor && !entity.hsColor && !entity.colorTempKelvin && !entity.effect && !entity.colorMode && !Object.entries(entity.attributes ?? {}).some(([key, value]) => ['brightness', 'rgb_color', 'hs_color', 'color_temp_kelvin', 'effect', 'color_mode'].includes(key) && value !== null && value !== undefined)) return undefined;
      return { ...change, brightness: 0, rgbColor: undefined, hsColor: undefined, colorTempKelvin: undefined, effect: undefined, colorMode: undefined, attributes: { ...entity.attributes, brightness: null, rgb_color: null, hs_color: null, color_temp_kelvin: null, effect: null, color_mode: null } };
    }
    if (domain === 'light') {
      const rgb = Array.isArray(data.rgb_color) && data.rgb_color.length === 3 && data.rgb_color.every(item => typeof item === 'number') ? data.rgb_color as [number, number, number] : undefined;
      const hs = Array.isArray(data.hs_color) && data.hs_color.length === 2 && data.hs_color.every(item => typeof item === 'number') ? data.hs_color as [number, number] : undefined;
      if (rgb || hs) { const color = rgb ?? hsToRgb(hs![0], hs![1]) as [number, number, number], hue = hs ?? rgbToHs(color) as [number, number]; change.rgbColor = color; change.hsColor = hue; change.colorMode = rgb && !hs ? 'rgb' : 'hs'; }
      if (finiteNumber(data.color_temp_kelvin) !== undefined) { change.colorTempKelvin = finiteNumber(data.color_temp_kelvin); change.colorMode = 'color_temp'; }
      if (typeof data.effect === 'string') change.effect = data.effect;
    }
    return change;
  }
  if (domain === 'lock' && (service === 'lock' || service === 'unlock')) return { state: service === 'lock' ? 'locked' : 'unlocked' };
  if (domain === 'cover' && (service === 'open_cover' || service === 'close_cover')) return { state: service === 'open_cover' ? 'open' : 'closed', ...(entity.currentPosition !== undefined ? { currentPosition: service === 'open_cover' ? 100 : 0 } : {}) };
  if (domain === 'cover' && service === 'stop_cover') return entity.state === 'opening' || entity.state === 'closing' ? { state: entity.currentPosition === 0 ? 'closed' : 'open' } : undefined;
  if ((domain === 'input_select' || domain === 'select') && service === 'select_option' && typeof data.option === 'string') return { state: data.option };
  if (domain === 'alarm_control_panel' && alarmStates[service]) return { state: alarmStates[service] };
  // The swipe presets (`sh.tile-swipe@1`): a cover's position, a fan's speed and a speaker's volume move the entity the way the call asks.
  if (domain === 'cover' && service === 'set_cover_position') {
    const position = finiteNumber(data.position);
    return position === undefined ? undefined : { currentPosition: position, state: position > 0 ? 'open' : 'closed' };
  }
  if (domain === 'fan' && service === 'set_percentage') {
    const percentage = finiteNumber(data.percentage);
    return percentage === undefined ? undefined : { percentage, state: percentage > 0 ? 'on' : 'off' };
  }
  if (domain === 'media_player' && service === 'volume_set') {
    const level = finiteNumber(data.volume_level);
    return level === undefined ? undefined : { volumeLevel: level };
  }
  if (domain === 'climate' && service === 'set_temperature') {
    const change: Partial<NativeState> = {}, set = (key: 'temperature' | 'targetTempHigh' | 'targetTempLow', from: string) => {
      const n = finiteNumber(data[from]); if (n !== undefined) change[key] = n;
    };
    set('temperature', 'temperature'); set('targetTempHigh', 'target_temp_high'); set('targetTempLow', 'target_temp_low');
    return Object.keys(change).length ? change : undefined;
  }
  if (domain === 'climate' && service === 'set_hvac_mode' && typeof data.hvac_mode === 'string') return { state: data.hvac_mode };
  if (domain === 'climate' && service === 'set_fan_mode' && typeof data.fan_mode === 'string') return { fanMode: data.fan_mode };
  return undefined;
}

/**
 * Applies a resolved call to the overlay. The returned overlay is `overlay` itself when the call changes nothing the
 * preview simulates, so a view bound to it does not redraw. No device is touched.
 */
export function applyCall(house: House, overlay: Overlay, call: ResolvedCall): Overlay {
  let entities = overlay.entities, changed = false;
  const visited = new Set<string>();
  const apply = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const entity = shownEntity(house, { ...overlay, entities }, id);
    if (!entity || isDead(entity.state)) return;
    const members = entity.attributes?.entity_id;
    if (domainOf(id) === 'light' && (call.service === 'turn_on' || call.service === 'turn_off') && Array.isArray(members))
      for (const member of members) if (typeof member === 'string') apply(member);
    const change = changeFor(domainOf(id), call.service, entity, call.data);
    if (!change || Object.entries(change).every(([key, next]) => (entity as Record<string, unknown>)[key] === next)) return;
    entities = { ...entities, [id]: { ...entities[id], ...change } };
    changed = true;
  };
  for (const id of call.entityIds) apply(id);
  return changed ? { ...overlay, entities } : overlay;
}
/** What a call's `optimistic` entry put on an entity, and when it goes back. */
export interface OptimisticState { entityId: string; value: string; revertAfterMs: number }
/**
 * The states a call declares until Home Assistant's own arrive (`call-service.optimistic`), laid over `after`, the overlay with the
 * simulated call. An entity the simulation already moved keeps that answer: it stands for the house's confirmation.
 */
export function applyOptimistic(house: House, before: Overlay, after: Overlay, call: CallService, env: Environment): { overlay: Overlay; held: OptimisticState[] } {
  let overlay = after;
  const held: OptimisticState[] = [];
  for (const entry of call.optimistic ?? []) {
    if (!('sourceId' in entry)) continue;
    const read = env.read(entry.sourceId, ['entityId']);
    if (read.status !== 'value' || typeof read.value !== 'string') continue;
    const entityId = read.value, was = shownEntity(house, before, entityId);
    if (!was || was.state !== shownEntity(house, after, entityId)?.state || was.state === entry.value) continue;
    overlay = { ...overlay, entities: { ...overlay.entities, [entityId]: { ...overlay.entities[entityId], state: entry.value } } };
    held.push({ entityId, value: entry.value, revertAfterMs: revertMs(entry)! });
  }
  return { overlay, held };
}
/** Takes an optimistic state off again, unless something else has changed the entity since. */
export function revertOptimistic(overlay: Overlay, { entityId, value }: OptimisticState): Overlay {
  if (overlay.entities[entityId]?.state !== value) return overlay;
  const { state: _state, ...rest } = overlay.entities[entityId];
  void _state;
  const { [entityId]: _entity, ...others } = overlay.entities;
  void _entity;
  return { ...overlay, entities: Object.keys(rest).length ? { ...others, [entityId]: rest } : others };
}
/**
 * The key of the person whose Home Assistant user is looking, from the house's own people (`roomResidentID` in the app); undefined
 * until both are known.
 */
export function viewerResident(house: House): string | undefined {
  const viewer = house.viewer?.userId?.toLowerCase(), people = jsonRecord(house.houseConfig?.chores)?.people;
  if (!viewer || !Array.isArray(people)) return undefined;
  const person = people.map(jsonRecord).find(item => typeof item?.haUserId === 'string' && item.haUserId.toLowerCase() === viewer);
  return typeof person?.key === 'string' ? person.key : undefined;
}
/** Writes a `set-local` value into the overlay. */
export const applyLocal = (overlay: Overlay, stateId: string, next: RuntimeLocalValue): Overlay =>
  ({ ...overlay, local: { ...overlay.local, [stateId]: next } });
/** The text a read gave, for tests and labels. */
export const readText = (read: ReadResult) => read.status === 'value' ? scalarText(read.value) : undefined;
