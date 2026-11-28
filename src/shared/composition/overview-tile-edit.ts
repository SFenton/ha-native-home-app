import type { CompositionDocument, CompositionNode } from './schema';

type Source = CompositionDocument['dataSources'][number];
type Overview = Extract<CompositionNode, { type: 'room-overview-tile' }>;
type StateTile = Extract<CompositionNode, { type: 'state-tile' }>;

/** A Power disc may only command the exact aggregate and members shown by the tile. */
export function isOverviewPowerPair(status: Source | undefined, power: Source | undefined): boolean {
  if (status?.kind !== 'model' || status.model !== 'home-status@1' || power?.kind !== 'model' || power.model !== 'home-light@1') return false;
  const members = power.inputs.memberEntityIds?.length ? power.inputs.memberEntityIds : [power.inputs.entityId];
  return status.inputs.projection === 'lights' && status.inputs.format === 'room'
    && status.inputs.entityIds.length === members.length
    && status.inputs.entityIds.every(id => members.some(member => member.value === id.value))
    && (status.inputs.rangeEntityId?.value ?? status.inputs.entityIds[0]?.value) === power.inputs.entityId.value;
}

export function overviewTileSources(document: CompositionDocument, powerId?: string) {
  const power = document.dataSources.find(source => source.id === powerId);
  return document.dataSources.filter((source): source is Extract<Source, { model: 'home-status@1' }> => source.kind === 'model' && source.model === 'home-status@1'
    && (powerId === undefined || isOverviewPowerPair(source, power)));
}

/** Moves presentation and action together without changing the node's identity or dependencies. */
export function authoredOverviewTile({ type: _, props: { sourceId, words, ...face }, action, ...node }: Overview): StateTile {
  return { ...node, type: 'state-tile', binding: { sourceId, projection: 'status-overview@1' },
    props: { overviewFace: { ...face, ...(action && { action }) }, ...(words && { words }) } };
}
