import { useCallback } from 'react';
import { replaceStyle, usedBy, stateTiles } from '../../shared/composition/state-style-library';
import { resolveTileStyle, type StateStyleDefinition } from '../../shared/composition/state-styles';
import type { CompositionDocument } from '../../shared/composition/schema';
import { useRows } from '../rowsContext';

/** The document style `id`, whether it can be edited, and how to change it. */
export function useStyle(id: string) {
  const { document, onChange } = useRows();
  const saved = document.stateStyles?.styles.find(item => item.id === id);
  const style = saved;
  const readOnly = !saved;
  const edit = useCallback((next: StateStyleDefinition, group?: string) => {
    if (document.stateStyles) onChange({ ...document, stateStyles: replaceStyle(document.stateStyles, id, next) }, group);
  }, [document, id, onChange]);
  return { document, onChange, style, readOnly, edit, uses: styleUses(document, id), tiles: tilesOf(document, id) };
}

/** The tiles that draw with the document style `id`. */
export const tilesOf = (document: CompositionDocument, id: string) =>
  stateTiles(document).filter(tile => resolveTileStyle(tile.binding, document.stateStyles)?.id === id);

/** How many tiles use the document style `id`. */
export const styleUses = (document: CompositionDocument, id: string): number => document.stateStyles?.styles.some(item => item.id === id) ? usedBy(document, id) : tilesOf(document, id).length;
