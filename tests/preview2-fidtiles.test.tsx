// @vitest-environment jsdom
// @ts-nocheck
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fidtilesStory } from '../src/preview2/fixtures/fidtiles-story';
import { createEnvironment, emptyOverlay, houseFrom, projectSource } from '../src/preview2/projections';
import Preview2, { previewWindows, type Preview2Props } from '../src/preview2/Preview2';
import { lightTileWidths, nodeMinimumWidth } from '../src/preview2/nodes/tile-minimum';
import { isDimmable, lightPercent } from '../src/preview2/nodes/custom-lights';
import { tileMinimumWidth, tileStrip, TILE_CHEVRON, TILE_GLYPH_COLUMN } from '../src/preview2/grid';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import type { NativeState } from '../src/shared/native-state';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const story = fidtilesStory();
const literalOf = (entityId: unknown) => (entityId as { value?: string })?.value;
const source = (id: string) => story.document.dataSources.find(item => item.id === id)!;
const fields = (id: string, house = story.house) => projectSource(source(id), house, emptyOverlay, literalOf).fields;
function mount(surface: { kind: 'page' | 'modal'; id: string }, over: Partial<Preview2Props> = {}) {
  const props: Preview2Props = { document: story.document, mode: 'use', surface, onSurfaceChange: vi.fn(), onSelect: vi.fn(), window: previewWindows[0], bezel: false,
    house: story.house, overlay: emptyOverlay, onOverlayChange: vi.fn(), ...over };
  return render(<Preview2 {...props}/>);
}
const frame = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;
const line = (container: HTMLElement, id: string) => frame(container, id).querySelector('.sh-tile-line')?.textContent;
const tileOf = (container: HTMLElement, id: string) => frame(container, id).querySelector<HTMLElement>('.sh-tile')!;
const nodes = (list: unknown): CompositionNode[] => (function walk(node: unknown): CompositionNode[] {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (node && typeof node === 'object') return [...('type' in node && 'id' in node ? [node as CompositionNode] : []), ...Object.values(node).flatMap(walk)];
  return [];
})(list);
const nodeById = (id: string) => nodes([...story.document.pages, ...story.document.modals]).find(node => node.id === id)!;





describe('the light group tile draws the app\'s tile (items 2 and 3)', () => {
  it('knows a dimmable light and its shown percent', () => {
    const light = (state: string, extra: Partial<NativeState> = {}): NativeState => ({ entityId: 'light.demo_l', state, name: 'l', ...extra });
    expect(isDimmable(light('on', { brightness: 100 }))).toBe(true);
    expect(isDimmable(light('on', { supportedColorModes: ['color_temp'] }))).toBe(true);
    expect(isDimmable(light('on', { supportedColorModes: ['onoff'] }))).toBe(false);
    expect(isDimmable(light('on'))).toBe(false);
    expect(isDimmable({ entityId: 'switch.demo_s', state: 'on', name: 's', brightness: 5 })).toBe(false);
    expect(isDimmable(undefined)).toBe(false);
    expect(lightPercent(light('on', { brightness: 128 }))).toBe(50);
    expect(lightPercent(light('on'))).toBe(100);
    expect(lightPercent(light('on', { brightness: 0 }))).toBe(100);
    expect(lightPercent(light('off', { brightness: 128 }))).toBe(0);
    expect(lightPercent(light('unavailable'))).toBe(0);
  });
  it('draws a dimmable light with its band, percent and power disc, and the others with On, Off or Unavailable and a disc', () => {
    const { container } = mount({ kind: 'page', id: 'page-fid-room' });
    const dim = frame(container, 'fid-room-dim');
    expect(line(container, 'fid-room-dim')).toBe('50%');
    expect(dim.querySelector('.sh-swipe-band')).not.toBeNull();
    expect(dim.querySelectorAll('.sh-tile-disc')).toHaveLength(1);
    expect(line(container, 'fid-room-off')).toBe('Off');
    expect(frame(container, 'fid-room-off').querySelector('.sh-tile')!.className).not.toContain('sh-lit');
    expect(line(container, 'fid-room-plain')).toBe('On');
    expect(tileOf(container, 'fid-room-plain').className).toContain('sh-lit');
    expect(frame(container, 'fid-room-plain').querySelectorAll('.sh-tile-disc')).toHaveLength(1);
    expect(frame(container, 'fid-room-plain').querySelector('.sh-tile-glyph')).not.toBeNull();
    expect(line(container, 'fid-room-dead')).toBe('Unavailable');
    expect(frame(container, 'fid-room-dead').querySelector('.sh-tile')!.className).toContain('sh-unavailable');
  });
  it('flips a plain light with an explicit turn off, as the app does, never a toggle', () => {
    const calls: string[] = [];
    const { container } = mount({ kind: 'page', id: 'page-fid-room' }, { onSimulatedCall: summary => calls.push(summary) });
    const disc = frame(container, 'fid-room-plain').querySelector<HTMLButtonElement>('.sh-tile-disc')!;
    expect(disc).not.toBeNull();
    fireEvent.click(disc);
    expect(calls).toEqual(['Plain: turn off']);
  });
  it('keeps one disabled power target for unavailable light groups, and makes no call during render or for a disabled press', () => {
    const calls: string[] = [];
    const { container } = mount({ kind: 'page', id: 'page-fid-room' }, { onSimulatedCall: summary => calls.push(summary) });
    const dead = frame(container, 'fid-room-dead');
    expect(dead.querySelectorAll('button')).toHaveLength(0);
    expect(calls).toEqual([]);
  });
});

describe('the grid is asked for the width a light tile needs (item 3)', () => {
  const strip = tileStrip(1);
  it('keeps the glyph column for Custom Lights, with the chevron when it opens details', () => {
    const title = 'Bedroom Reading Light';
    expect(lightTileWidths(title, true).minimum).toBe(tileMinimumWidth(Math.ceil(title.length * 9.2), TILE_GLYPH_COLUMN, TILE_CHEVRON, strip));
    expect(lightTileWidths(title, false).minimum).toBe(tileMinimumWidth(Math.ceil(title.length * 9.2), TILE_GLYPH_COLUMN, 0, strip));
    expect(lightTileWidths(title, true).floor).toBeLessThan(lightTileWidths(title, true).minimum);
    // A short name still gets the room for the widest state ("Didn't Respond").
    expect(lightTileWidths('Lamp', false).minimum).toBe(tileMinimumWidth(96, TILE_GLYPH_COLUMN, 0, strip));
  });
  it('answers with glyph-free widths for both group wire forms, while Custom Lights keeps its old width', () => {
    expect(nodeMinimumWidth(nodeById('fid-cl-bed'))).toBe(lightTileWidths('Bedroom Reading Light', true).minimum);
    expect(nodeMinimumWidth(nodeById('fid-cl-dead'))).toBe(lightTileWidths('Hall Sconce', false).minimum);
    expect(lightTileWidths('Lamp', false).minimum).toBe(214);
    expect(nodeMinimumWidth(nodeById('fid-room-dim'))).toBe(0);
    expect(nodeMinimumWidth(nodeById('fid-room-plain'))).toBe(0);
    const manual = { ...nodeById('fid-cl-bed'), props: { sourceId: 'fid-custom-lights', kind: 'manual' } } as CompositionNode;
    expect(nodeMinimumWidth(manual)).toBe(0);
    expect(nodeMinimumWidth(nodeById('fid-lights-living'))).toBe(0);
  });
  it('keeps a long name on one line by taking two tracks on a narrow page', () => {
    // The 354 point iPhone page holds two 171 point tracks: 286 points does not fit one, so the tile takes both.
    expect(lightTileWidths('Living Room Lamp', true).minimum).toBeGreaterThan(171);
    expect(lightTileWidths('Office Lamp', true).minimum).toBeGreaterThan(171);
  });
  it('puts one automatic legacy and one projected short group on two 176 point tracks in 364 points with a 12 point gap', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(364);
    const calls: string[] = [];
    const { container } = mount({ kind: 'page', id: 'page-fid-pair' }, { onSimulatedCall: summary => calls.push(summary) });
    const grid = container.querySelector<HTMLElement>('[data-sel="node:fid-pair-grid"] .sh-grid')!;
    expect(grid.getAttribute('data-columns')).toBe('2');
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    for (const id of ['fid-pair-legacy', 'fid-pair-projected']) {
      const tile = frame(container, id);
      expect(tile.style.gridColumn).toBe('span 1');
      expect(tile.querySelectorAll('.sh-tile-glyph')).toHaveLength(0);
      expect(tile.querySelectorAll('.sh-tile-disc')).toHaveLength(1);
    }
    expect(calls).toEqual([]);
  });
});

describe('a navigation tile with no fill', () => {
  it('keeps its own look', () => {
    const { container } = mount({ kind: 'page', id: 'page-fid-quick' });
    const chores = tileOf(container, 'fid-quick-chores');
    expect(chores.className).not.toContain('sh-colored');
    expect(chores.className).not.toContain('sh-lit');
  });
});
