import type { CompositionDocument, CompositionNode } from './schema';

export const NAVIGATION_ITEMS_PROJECTION = 'navigation-items@1';
export const navigationItemsGridCapability = 'sh.grid-navigation-items@1';
type Grid = Extract<CompositionNode, { type: 'tile-grid' }>;
type LegacyGrid = Extract<CompositionNode, { type: 'room-navigation-grid' }>;

export const navigationGridDefaults = {
  minimum: 'tile-dynamic-type@1', maxColumns: 4, spacing: { type: 'token', name: 'm' },
  equalRowHeights: true, shortRow: 'share', fold: 'container',
} as const satisfies Grid['props'];

export function authoredNavigationGrid({ binding, props: _props, ...node }: LegacyGrid): Grid {
  return { ...node, type: 'tile-grid', binding: { projection: NAVIGATION_ITEMS_PROJECTION, sourceId: binding.sourceId },
    props: navigationGridDefaults, children: [] };
}

export function navigationGridSources(document: CompositionDocument) {
  return document.dataSources.filter(source => source.kind === 'model' && source.model === 'room-navigation@1');
}

/** The source supplying actions, including in the old sheet-level lowering walk. */
export function navigationGridSourceId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('type' in value) || !('binding' in value)) return undefined;
  const binding = value.binding;
  if (!binding || typeof binding !== 'object' || !('sourceId' in binding) || typeof binding.sourceId !== 'string') return undefined;
  if (value.type === 'room-navigation-grid' ||
      (value.type === 'tile-grid' && 'projection' in binding && binding.projection === NAVIGATION_ITEMS_PROJECTION)) return binding.sourceId;
  return undefined;
}
