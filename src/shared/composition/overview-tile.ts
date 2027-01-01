import type { CompositionDocument, CompositionNode } from './schema';

type Source = CompositionDocument['dataSources'][number];
type Overview = Extract<CompositionNode, { type: 'room-overview-tile' }>;
export function overviewTileSources(document: CompositionDocument) {
  return document.dataSources.filter((source): source is Extract<Source, { model: 'home-status@1' }> => source.kind === 'model' && source.model === 'home-status@1'
    );
}

export const authoredOverviewTile = (node: Overview): Overview => node;
