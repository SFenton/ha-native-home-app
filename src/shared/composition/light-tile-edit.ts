import type { CompositionDocument, CompositionNode } from './schema';

type LightGroupTile = Extract<CompositionNode, { type: 'light-group-tile' }>;
type StateTile = Extract<CompositionNode, { type: 'state-tile' }>;

export const lightTileSources = (document: CompositionDocument) =>
  document.dataSources.filter(source => source.kind === 'model' && source.model === 'home-light@1');

export function authoredLightTile({ props: { sourceId, ...props }, ...node }: LightGroupTile): StateTile {
  return { ...node, type: 'state-tile', binding: { sourceId, projection: 'light-level@1' }, props };
}
