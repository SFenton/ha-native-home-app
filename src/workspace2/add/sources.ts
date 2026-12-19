import type { CompositionDocument } from '../../shared/composition/schema';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { holdsEntity, humidifiersOf } from './catalog';
import type { ComponentEntry } from '../../shared/composition/schema';
import { defaultOf } from '../params';
import { acceptsClimateMenus, acceptsClimateNotice, CLIMATE_AWAY_PROJECTION, CLIMATE_MENUS_PROJECTION } from '../../shared/composition/climate';
import { climateSourcesFor } from '../../shared/composition/climate-presentation-edit';
import { overviewTileSources } from '../../shared/composition/overview-tile-edit';
import { overviewWordKeys, wordProblems } from '../../shared/composition/state-words';
import type { CompositionNode } from '../../shared/composition/schema';

type Source = CompositionDocument['dataSources'][number];
const literal = (value: string) => ({ type: 'literal' as const, value });

/** The entity a data source reads, when it reads exactly one. */
export function sourceEntity(source: Source | undefined): string | undefined {
  if (!source) return undefined;
  if (source.kind === 'ha-entity') return source.entityId.type === 'literal' ? source.entityId.value : undefined;
  const inputs = (source as { inputs?: { entityId?: { type?: string; value?: string } } }).inputs;
  return inputs?.entityId?.type === 'literal' ? inputs.entityId.value : undefined;
}

/** A source that reads `entityId` (`model` limits it to that model), or a new one. Reuses before it creates. */
export function ensureSource(document: CompositionDocument, entityId: string, model?: 'power-toggle@1'): { document: CompositionDocument; sourceId: string } {
  const found = document.dataSources.find(source => holdsEntity(source, model, entityId));
  if (found) return { document, sourceId: found.id };
  const taken = new Set(document.dataSources.map(item => item.id));
  const base = model ? `power-${entityId.replace(/[^A-Za-z0-9_-]/g, '-')}` : entityId;
  let id = base, count = 1;
  while (taken.has(id)) id = `${base}-${++count}`;
  const source: Source = model ? { id, kind: 'model', model, inputs: { entityId: literal(entityId) } } : { id, kind: 'ha-entity', entityId: literal(entityId) };
  return { document: { ...document, dataSources: [...document.dataSources, source] }, sourceId: id };
}

type NodeRefs = { type: string; binding?: { sourceId?: string; projection?: string }; props?: Record<string, unknown>; action?: { type: string; sourceId?: string; modalId?: string } };

/** The id of the data source a node reads through `binding.sourceId` or `props.sourceId`. */
export function nodeSourceId(document: CompositionDocument, path: EditorPath): string | undefined {
  const node = valueAt(document, path) as NodeRefs | undefined;
  const id = node?.binding?.sourceId ?? node?.props?.sourceId;
  return typeof id === 'string' && id ? id : undefined;
}

/** A model source that reads one entity through a literal `entityId` input (a power switch, a light, a camera, a door, an alarm). */
const entityModel = (source: Source | undefined) => source?.kind === 'model' && sourceEntity(source) !== undefined ? source : undefined;

/**
 * The source for a node that now reads `entityId`: when the node's current source is a model that reads one entity, a copy of it
 * with the entity swapped (any input that named the old entity follows, the member list of a group is dropped), reused when the
 * document already holds an identical one; otherwise the plain entity source.
 */
function sourceForNode(document: CompositionDocument, current: Source | undefined, entityId: string, power: boolean): { document: CompositionDocument; sourceId: string } {
  const model = entityModel(current) as (Source & { kind: 'model'; inputs: Record<string, unknown> }) | undefined;
  if (!model || model.model === 'power-toggle@1' || power) return ensureSource(document, entityId, power || model?.model === 'power-toggle@1' ? 'power-toggle@1' : undefined);
  const old = sourceEntity(model);
  const swap = (value: unknown): unknown => value && typeof value === 'object' && !Array.isArray(value) && (value as { type?: string }).type === 'literal' && (value as { value?: unknown }).value === old ? literal(entityId) : value;
  const inputs = Object.fromEntries(Object.entries(model.inputs).filter(([key]) => key !== 'memberEntityIds').map(([key, value]) => [key, swap(value)]));
  const twin = document.dataSources.find(source => source.kind === 'model' && source.model === model.model && JSON.stringify((source as { inputs?: unknown }).inputs) === JSON.stringify(inputs));
  if (twin) return { document, sourceId: twin.id };
  const taken = new Set(document.dataSources.map(item => item.id));
  const base = `${model.model.replace(/@\d+$/, '')}-${entityId.replace(/[^A-Za-z0-9_-]/g, '-')}`;
  let id = base, count = 1;
  while (taken.has(id)) id = `${base}-${++count}`;
  return { document: { ...document, dataSources: [...document.dataSources, { ...model, id, inputs } as Source] }, sourceId: id };
}

/** Rewrites the node's own references to `sourceId` (`binding.sourceId`, `props.sourceId`, a power action's `sourceId`). */
function pointAt(document: CompositionDocument, path: EditorPath, sourceId: string): CompositionDocument {
  const node = valueAt(document, path) as NodeRefs | undefined;
  if (!node) throw new Error('The selected item no longer exists');
  let next = document;
  if (node.binding) next = replaceAt(next, [...path, 'binding', 'sourceId'], sourceId);
  if (node.props && 'sourceId' in node.props) next = replaceAt(next, [...path, 'props', 'sourceId'], sourceId);
  if (node.action?.type === 'domain') next = replaceAt(next, [...path, 'action', 'sourceId'], sourceId);
  // A camera tile opens a sheet that must play the same camera, so the sheet follows in the same step.
  const old = node.props?.sourceId, sheet = node.type === 'camera-tile' ? node.action?.modalId : undefined;
  const modalAt = document.modals.findIndex(modal => modal.id === sheet);
  if (typeof old === 'string' && old !== sourceId && modalAt >= 0) {
    const follow = (value: unknown): unknown => Array.isArray(value) ? value.map(follow) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, key === 'sourceId' && child === old ? sourceId : follow(child)])) : value;
    next = replaceAt(next, ['modals', modalAt, 'components'], follow(document.modals[modalAt].components));
  }
  return next;
}

/**
 * Points the node at `path` at an entity: finds or creates the data source (of the model the node already reads, so a light
 * stays a light) and rewrites the node's own references to it, in one document so it is one undo step.
 */
export function bindEntity(document: CompositionDocument, path: EditorPath, entityId: string): CompositionDocument {
  const node = valueAt(document, path) as NodeRefs | undefined;
  if (!node) throw new Error('The selected item no longer exists');
  if (node.type === 'state-tile' && (node.binding as { entityId?: string } | undefined)?.entityId)
    return replaceAt(document, [...path, 'binding', 'entityId'], entityId);
  const power = node.type === 'action-tile' || node.action?.type === 'domain';
  const currentId = nodeSourceId(document, path);
  const { document: withSource, sourceId } = sourceForNode(document, document.dataSources.find(source => source.id === currentId), entityId, power);
  return pointAt(withSource, path, sourceId);
}

/** Points the node at an existing source (a "Models" choice). */
export const bindSource = (document: CompositionDocument, path: EditorPath, sourceId: string): CompositionDocument => pointAt(document, path, sourceId);

/** Whether the camera tile at `path` is the only node that opens its sheet, so the sheet may follow a new camera. */
function ownsSheet(document: CompositionDocument, path: EditorPath): boolean {
  const modalId = (valueAt(document, path) as NodeRefs | undefined)?.action?.modalId;
  const count = (value: unknown): number => Array.isArray(value) ? value.reduce<number>((sum, child) => sum + count(child), 0) : value && typeof value === 'object'
    ? Object.entries(value).reduce<number>((sum, [key, child]) => sum + (key === 'modalId' && child === modalId ? 1 : count(child)), 0) : 0;
  return modalId !== undefined && count(document.pages) + count(document.modals) + count(document.navigation) === 1;
}

/**
 * What a node's data field offers: whether a Home Assistant entity can be picked (the node reads one entity, or nothing yet),
 * and the model sources it may switch to (same model as now, reading no single entity).
 */
export function sourceChoices(document: CompositionDocument, path: EditorPath): { acceptsEntity: boolean; models: Source[] } {
  const node = valueAt(document, path) as NodeRefs | undefined;
  const current = document.dataSources.find(source => source.id === nodeSourceId(document, path));
  const projection = node?.type === 'state-tile' ? node.binding?.projection : undefined;
  const bedFace = projection === 'tile-face@1';
  const wakeFace = projection === 'wake-tile-face@1';
  if (projection === 'room-state@1') return { acceptsEntity: true, models: [] };
  if (node?.type === 'status-chip') return { acceptsEntity: false, models: overviewTileSources(document) };
  if (projection === 'status-overview@1') {
    const props = (node as Extract<CompositionNode, { type: 'state-tile' }>).props;
    return { acceptsEntity: false, models: overviewTileSources(document, props.overviewFace?.powerSourceId)
      .filter(source => !props.words || !wordProblems(props.words, overviewWordKeys(source.inputs.projection)).length) };
  }
  if (node?.type === 'inline-alert' && node.binding?.projection === CLIMATE_AWAY_PROJECTION)
    return { acceptsEntity: false, models: climateSourcesFor(document, acceptsClimateNotice) };
  if (node?.type === 'bound-control' && node.binding?.projection === CLIMATE_MENUS_PROJECTION)
    return { acceptsEntity: false, models: climateSourcesFor(document, acceptsClimateMenus) };
  if (node?.type === 'inline-alert' || (node?.type === 'room-device-control' && node.props?.control === 'humidifier-fault-notice')) {
    return { acceptsEntity: false, models: humidifiersOf(document) };
  }
  if (bedFace || wakeFace) return {
    acceptsEntity: false,
    models: document.dataSources.filter(source => source.kind === 'model' && source.model === 'bedroom-provider@1'
      && source.inputs.kind === (wakeFace ? 'wake-light' : 'bed-side')),
  };
  // A camera is more than one entity (its stream, snapshot and recording belong together), so it is swapped for another camera source, never re-pointed.
  const camera = current?.kind === 'model' && current.model === 'camera-stream@1';
  const acceptsEntity = !current || (sourceEntity(current) !== undefined && !camera);
  const models = document.dataSources.filter(source => source.kind === 'model' && (camera ? source.model === 'camera-stream@1' && (source.id === current?.id || ownsSheet(document, path)) : sourceEntity(source) === undefined)
    && (!current || (current.kind === 'model' && current.model === source.model)));
  return { acceptsEntity, models };
}

/** The entity a node is bound to, if its source reads one. */
export function boundEntity(document: CompositionDocument, path: EditorPath): string | undefined {
  const node = valueAt(document, path) as { binding?: { sourceId?: string; entityId?: string }; props?: { sourceId?: string } } | undefined;
  if (node?.binding?.entityId) return node.binding.entityId;
  const id = node?.binding?.sourceId ?? node?.props?.sourceId;
  return sourceEntity(document.dataSources.find(source => source.id === id));
}

/** Domains a node's source model accepts for its one entity; the compiler rejects any other (spec 8.1). */
export const modelDomains = (source: Source): readonly string[] | undefined => {
  if (source.kind !== 'model') return undefined;
  switch (source.model) {
    case 'power-toggle@1': return ['switch', 'input_boolean'];
    case 'home-light@1': return ['light', 'switch', 'input_boolean'];
    case 'camera-stream@1': return ['camera'];
    case 'alarm-mode@1': return ['alarm_control_panel'];
    case 'security-door@1': return [source.inputs.kind === 'lock' ? 'lock' : 'cover'];
    case 'household-away-status@1': return ['sensor'];
    default: return undefined;
  }
};

/**
 * The domains the entity picker may offer a node: those its current source model accepts, else (no source yet) those its type
 * needs. `undefined` means any entity fits (a plain entity source). A picker choice outside this set would leave the draft
 * invalid, so the picker lists nothing else; to read a light, add a Toggle or Light tile from Entities instead.
 */
export function acceptedDomains(document: CompositionDocument, path: EditorPath, byType: Readonly<Record<string, readonly string[]>> = {}): readonly string[] | undefined {
  const node = valueAt(document, path) as { binding?: { entityId?: string; styleId?: string } } | undefined;
  if (node?.binding?.entityId) return document.stateStyles?.styles.find(style => style.id === node.binding?.styleId)?.domain ? [document.stateStyles.styles.find(style => style.id === node.binding?.styleId)!.domain] : undefined;
  const current = document.dataSources.find(source => source.id === nodeSourceId(document, path));
  if (current) return modelDomains(current);
  return byType[String((valueAt(document, path) as { type?: string } | undefined)?.type)];
}

// MARK: - Pairing a template's Source setting with an entity

/** What a Source setting of a template pairs with: the single entity its default source reads, and the domains that source's model accepts. */
export interface Pairing {
  /** The model of the default source, or undefined when it is a plain entity source. */
  model: string | undefined;
  /** The domains the model accepts for its one entity; undefined when any entity fits. */
  domains: readonly string[] | undefined;
}

/**
 * Whether the Source setting `param` of `component` can be filled by naming one entity (the pairing step): its default source reads exactly one entity
 * and is a plain entity source or a model that is not a camera (a camera is more than one entity, so it is swapped for another camera source, never
 * re-pointed). A source that reads several entities, or none, stays a choice among the document's sources.
 */
export function pairingOf(document: CompositionDocument, component: ComponentEntry, param: string): Pairing | undefined {
  if (component.params?.find(item => item.name === param)?.kind !== 'source-id') return undefined;
  const source = document.dataSources.find(item => item.id === defaultOf(component, param));
  if (!source || sourceEntity(source) === undefined) return undefined;
  if (source.kind === 'model' && source.model === 'camera-stream@1') return undefined;
  return { model: source.kind === 'model' ? source.model : undefined, domains: modelDomains(source) };
}

/**
 * The source a place of a template reads once it is paired with `entityId`: the document's own source of the same model for that entity when there is
 * one, else a new one (a copy of the default source with the entity swapped), so a second place for the same entity shares the first one's source.
 *
 * @returns The document (with the new source, when one was made) and the id to write as the setting's argument.
 * @throws When the setting cannot be paired ({@link pairingOf}).
 */
export function pairSource(document: CompositionDocument, component: ComponentEntry, param: string, entityId: string): { document: CompositionDocument; sourceId: string } {
  if (!pairingOf(document, component, param)) throw new Error('This setting is not paired with an entity');
  const current = document.dataSources.find(item => item.id === defaultOf(component, param));
  // A source of the same model that already reads this entity is the one to share, whatever else it carries (a light group keeps its members).
  const model = current?.kind === 'model' ? current.model : undefined;
  const known = document.dataSources.find(item => (item.kind === 'model' ? item.model : undefined) === model && sourceEntity(item) === entityId);
  if (known) return { document, sourceId: known.id };
  return sourceForNode(document, current, entityId, model === 'power-toggle@1');
}
