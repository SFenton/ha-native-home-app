// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview2, { previewWindows, type Preview2Props } from '../src/preview2/Preview2';
import { fidtilesStory } from '../src/preview2/fixtures/fidtiles-story';
import { emptyOverlay } from '../src/preview2/projections';
import { overviewTileWidths, plainStateTileMinimum } from '../src/preview2/nodes/tile-minimum';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const story = fidtilesStory();
/** The overview page on a 364 point grid: two 176 point tracks. */
function mount(over: Partial<Preview2Props> = {}) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(364);
  return render(<Preview2 document={story.document} house={story.house} mode="use" surface={{ kind: 'page', id: 'page-fid-overview' }} window={previewWindows[0]} bezel={false}
    overlay={emptyOverlay} onOverlayChange={vi.fn()} onSurfaceChange={vi.fn()} onSelect={vi.fn()} {...over}/>).container;
}
/** Three tiles of one short name: the first shows a long line, the others a short one. */
function overviews(layout: { span?: number }) {
  const document = structuredClone(story.document), page = document.pages.find(item => item.id === 'page-fid-overview')!;
  const grid = page.components[0] as unknown as { children: { id: string; title: string; layout: object; props: { states: unknown[]; fallback: unknown } }[] };
  const tile = grid.children.find(child => child.id === 'fid-ov-partial')!;
  grid.children = ['long', 'short', 'again'].map(id => ({ ...structuredClone(tile), id }));
  for (const child of grid.children) Object.assign(child, { title: 'Den', layout, action: undefined });
  for (const child of grid.children) child.props.states = [{ state: 'active', appearance: child.props.fallback, text: child.id === 'long' ? 'Every window and door is open' : 'On' }];
  return document;
}
const frame = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-sel="node:${id}"]`)!;

describe('an overview tile takes the tracks its words need', () => {
  it('asks for the wider of its title and its line, with its glyph, chevron and disc', () => {
    const plain = overviewTileWidths('Office', '165 • 83.7 µg/m³', { chevron: false, power: false });
    expect(plain.minimum).toBeGreaterThan(overviewTileWidths('Office', '12', { chevron: false, power: false }).minimum);
    expect(overviewTileWidths('Office', '12', { chevron: false, power: false }).minimum).toBeLessThan(24 + 42 + 96);
    expect(overviewTileWidths('Office', '12', { chevron: true, power: true }).minimum).toBe(24 + 42 + 96 + 20 + 52);
    expect(overviewTileWidths('Master Bedroom Closet', '', { chevron: false, power: false }).minimum).toBeGreaterThan(plain.minimum);
  });
  it('gives a state tile without buttons its title and every word it can say, and no floor', () => {
    const short = plainStateTileMinimum('Den', ['', 'On', 'Off'], true);
    expect(short).toBeLessThan(24 + 42 + 96 + 20);
    expect(plainStateTileMinimum('Den', ['', 'On', 'Every window and door is open'], true)).toBeGreaterThan(short);
    expect(plainStateTileMinimum('Den', ['', 'On', 'Off'], false)).toBe(short - 20);
  });
  it('widens an Automatic tile for the line it shows now, and not for a short one', () => {
    const container = mount({ document: overviews({}) });
    expect(frame(container, 'long').style.gridColumn).toBe('span 2');
    expect(frame(container, 'long').querySelector('.sh-tile')!.className).toContain('sh-one-line');
    expect(frame(container, 'short').style.gridColumn).toBe('span 1');
    expect(frame(container, 'again').style.gridColumn).toBe('span 1');
  });
  it('keeps the width the author set, and lets its text wrap', () => {
    const container = mount({ document: overviews({ span: 1 }) });
    expect(frame(container, 'long').style.gridColumn).toBe('span 1');
    expect(frame(container, 'long').querySelector('.sh-tile')!.className).not.toContain('sh-one-line');
  });
});

describe('a read-only tile is flat (TileBehavior.inert)', () => {
  it('has no sheen or outline without an action, and keeps them with one', () => {
    const container = mount();
    expect(frame(container, 'fid-ov-missing').querySelector('.sh-tile')!.className).toContain('sh-flat');
    expect(frame(container, 'fid-ov-range').querySelector('.sh-tile')!.className).not.toContain('sh-flat');
  });
});
