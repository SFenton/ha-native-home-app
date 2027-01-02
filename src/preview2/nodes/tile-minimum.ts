import type { CompositionNode } from '../../shared/composition/schema';
import { TILE_CHEVRON, TILE_GLYPH_COLUMN, TILE_TEXT_FLOOR, tileMinimumWidth, tileStrip } from '../grid';

/** The widest state line a robot shows ("Returning • 100%"), by points at the tile's 13 point state text, standing in for the app's text measure. */
const WIDEST_STATE = 106;
/** A title's width at the tile's 17 point semibold text, estimated from its length (the app measures it; a browser cannot before it draws). */
export const titleWidth = (title: string): number => Math.ceil(title.length * 9.2);

/** The two widths a tile with discs draws by: the least that shows its text on one line (`gridMinimumWidth`), and the least that keeps the discs trailing (`floorWidth`). */
export interface TileWidths { minimum: number; floor: number }

/** `UKGlassTileView.gridMinimumWidth` and `floorWidth` for a navigation tile with `discs` controls and a chevron. */
export function discTileWidths(title: string, discs: number): TileWidths {
  const strip = tileStrip(discs);
  return {
    minimum: tileMinimumWidth(Math.max(titleWidth(title), WIDEST_STATE), TILE_GLYPH_COLUMN, TILE_CHEVRON, strip),
    floor: tileMinimumWidth(TILE_TEXT_FLOOR, TILE_GLYPH_COLUMN, TILE_CHEVRON, strip),
  };
}

const ruler: { context?: CanvasRenderingContext2D | null } = {};
/** The width of `text` on one line at the tile's own text: the 15 point bold title, or the 13 point state line. Estimated from its length where there is no canvas to measure on. */
function lineWidth(text: string, state: boolean): number {
  if (!text) return 0;
  const size = state ? 13 : 15;
  if (ruler.context === undefined) ruler.context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d') ?? null;
  if (!ruler.context) return Math.ceil(text.length * size * .54);
  ruler.context.font = `${state ? 400 : 700} ${size}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif`;
  return Math.ceil(ruler.context.measureText(text).width);
}
/** The two widths of an overview tile: its title and the line it shows now, beside its glyph and what else it draws. */
export function overviewTileWidths(title: string, line: string, { chevron, power, textScale = 1 }: { chevron: boolean; power: boolean; textScale?: number }): TileWidths {
  const strip = tileStrip(power ? 1 : 0), end = chevron ? TILE_CHEVRON : 0;
  return {
    minimum: tileMinimumWidth(Math.max(lineWidth(title, false), lineWidth(line, true)) * textScale, TILE_GLYPH_COLUMN, end, strip),
    floor: tileMinimumWidth(TILE_TEXT_FLOOR, TILE_GLYPH_COLUMN, end, strip),
  };
}

/** The least width of a state tile with no controls: its title and the longest line it can show, so a change of state never moves its neighbours. */
export function plainStateTileMinimum(title: string, lines: readonly string[], chevron: boolean, textScale = 1): number {
  const text = Math.max(lineWidth(title, false), ...lines.map(line => lineWidth(line, true))) * textScale;
  return tileMinimumWidth(text, TILE_GLYPH_COLUMN, chevron ? TILE_CHEVRON : 0, 0);
}

/** The widest state line a light tile shows, by points at the tile's 13 point state text ("Didn't Respond", `UKBrightnessTileView.stateCandidates`). */
const WIDEST_LIGHT_STATE = 96;
function lightWidths(title: string, glyph: number, chevron: boolean): TileWidths {
  const strip = tileStrip(1), end = chevron ? TILE_CHEVRON : 0;
  return {
    minimum: tileMinimumWidth(Math.max(titleWidth(title), WIDEST_LIGHT_STATE), glyph, end, strip),
    floor: tileMinimumWidth(TILE_TEXT_FLOOR, glyph, end, strip),
  };
}

/** `UKBrightnessTileView` on the Custom Lights and navigation faces: the leading glyph remains part of the tile. */
export function lightTileWidths(title: string, chevron: boolean): TileWidths {
  return lightWidths(title, TILE_GLYPH_COLUMN, chevron);
}

/** Width metrics for a `state-tile` with `discs` trailing controls, respecting `glyphPlacement: 'none'` and optional chevron. */
export function stateTileWidths(title: string, discs: number, noGlyph: boolean, chevron: boolean): TileWidths {
  if (!noGlyph) return discTileWidths(title, discs);
  const strip = tileStrip(discs), end = chevron ? TILE_CHEVRON : 0;
  return {
    minimum: tileMinimumWidth(Math.max(titleWidth(title), WIDEST_LIGHT_STATE), 0, end, strip),
    floor: tileMinimumWidth(TILE_TEXT_FLOOR, 0, end, strip),
  };
}

/**
 * The minimum width a grid child declares, or 0 for none (`UKGridMeasuring.gridMinimumWidth`). Only a tile with controls of its own
 * declares one: the robot tile (`UKServerUIRobotView`'s two discs and chevron), a state tile with buttons, and the light tiles (their power
 * disc, and the chevron of a Custom Lights tile that opens details); every other node keeps its span. An overview tile and a state tile
 * without buttons are sized by their words, so they tell their grid themselves (`useMinimumReport`).
 */
export function nodeMinimumWidth(node: CompositionNode): number {
  if (node.type === 'bound-control' && 'surface' in node.props && node.props.surface === 'key') return node.props.key?.size === 'compact' ? 44 : 56;
  // A state tile with buttons reports the width its buttons need (`sh.tile-parts@1`); the grid then widens it when its automatic width is unset.
  if (node.type === 'state-tile') {
    const discs = (node.props.discs?.length ?? 0) + (node.props.glyphPlacement === 'leading' ? 1 : 0);
    if (!discs) return 0;
    const carried = node.props.bodyDiscId !== undefined && node.props.glyphPlacement !== 'leading';
    return stateTileWidths(node.title, discs, !node.icon || carried, Boolean(node.action)).minimum;
  }
  return 0;
}

export type TileFit = 'natural' | 'ticker' | 'below';
export function tileFit(available: number, widths: TileWidths): TileFit { if (!(available > 0) || available + .5 >= widths.minimum) return 'natural'; return available + .5 >= widths.floor ? 'ticker' : 'below'; }
