// @vitest-environment jsdom
// @ts-nocheck
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { demoHouse } from '../src/preview2/demo-house';
import { emptyOverlay } from '../src/preview2/projections';
import Preview2, { previewWindows, type PreviewSurface } from '../src/preview2/Preview2';
import { withPose, type PreviewWindow } from '../src/preview2/windows';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import navigationItems from '../contract/corpus/accept/grid-navigation-items-room-collection.json';
import { textScales } from '../src/workspace2/simulator';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const base = homeDomains.document as unknown as CompositionDocument;
const named = (name: string) => previewWindows.find(item => item.name === name)!;
const duoFlat = withPose(named('Duo open, sideways'), 'flat'), duoBook = withPose(named('Duo open, sideways'), 'book');

type Grid = Extract<CompositionNode, { type: 'tile-grid' }>;
type RoomSection = Extract<CompositionNode, { type: 'room-section' }>;
const find = (nodes: readonly CompositionNode[], type: string): CompositionNode | undefined => {
  for (const node of nodes) {
    if (node.type === type) return node;
    const inside = 'children' in node && node.children ? find(node.children, type) : undefined;
    if (inside) return inside;
  }
  return undefined;
};
/** A copy of the Home page's first tile grid with `count` tiles, set to `fold`, `maxColumns` and `shortRow`. */
function withGrid(count: number, props: Partial<Grid['props']> = {}) {
  const document = structuredClone(base);
  const grid = find(document.pages.find(page => page.id === 'page-home')!.components, 'tile-grid') as Grid;
  const sample = grid.children[0];
  grid.children = Array.from({ length: count }, (_, at) => ({ ...structuredClone(sample), id: `fold_tile_${at}`, layout: { span: 1 } }));
  grid.props = { ...grid.props, ...props };
  return { document, gridId: grid.id, grid };
}
/**
 * Mounts a preview in `win`. Every element measures `width` wide and sits 16 pt in (the page's padding), as the page column of a Duo
 * does: 868 pt less 16 pt each side.
 */
function mount(document: CompositionDocument, win: PreviewWindow, surface: PreviewSurface = { kind: 'page', id: 'page-home' }, width = 836, textScale?: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(16);
  return render(<Preview2 document={document} mode="use" surface={surface} onSurfaceChange={vi.fn()} onSelect={vi.fn()} window={win}
    bezel={false} house={demoHouse(document)} overlay={emptyOverlay} onOverlayChange={vi.fn()} textScale={textScale}/>);
}
const gridOf = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-sel="node:${id}"] .sh-grid`)!;
/** The track widths of a grid in points, read from its template (the band's own track and any `fr` part excluded where noted). */
const tracks = (grid: HTMLElement) => grid.style.gridTemplateColumns.split(' ').map(part => parseFloat(part));

describe('S1/S2: a fold: page grid in the Duo, flat and book', () => {
  it('lays four 200 pt cells flat and 2 + 2 around the band in book (214 and 172)', () => {
    const { document, gridId } = withGrid(4, { fold: 'page' });
    const flat = mount(document, duoFlat);
    const flatGrid = gridOf(flat.container, gridId);
    expect(flatGrid.getAttribute('data-columns')).toBe('4');
    expect(flatGrid.hasAttribute('data-banded')).toBe(false);
    expect(flatGrid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    cleanup();
    const book = mount(document, duoBook);
    const bookGrid = gridOf(book.container, gridId);
    expect(bookGrid.getAttribute('data-columns')).toBe('4');
    expect(bookGrid.hasAttribute('data-banded')).toBe(true);
    expect(tracks(bookGrid).map(Math.round)).toEqual([214, 214, 16, 172, 172]);
    const columns = [0, 1, 2, 3].map(at => book.container.querySelector<HTMLElement>(`[data-sel="node:fold_tile_${at}"]`)!.style.gridColumn);
    expect(columns).toEqual(['1 / span 1', '2 / span 1', '4 / span 1', '5 / span 1']);
  });

  it('gives a 3-column grid 2 columns, flat and in book', () => {
    const { document, gridId } = withGrid(4, { fold: 'page', maxColumns: 3 });
    expect(gridOf(mount(document, duoFlat).container, gridId).getAttribute('data-columns')).toBe('2');
    cleanup();
    const book = gridOf(mount(document, duoBook).container, gridId);
    expect(book.getAttribute('data-columns')).toBe('2');
    expect(book.hasAttribute('data-banded')).toBe(true);
  });

  it('leaves a fold: container grid alone in both poses (D4)', () => {
    const { document, gridId } = withGrid(4, { fold: 'container' });
    for (const win of [duoFlat, duoBook]) {
      const grid = gridOf(mount(document, win).container, gridId);
      expect(grid.getAttribute('data-columns')).toBe('4');
      expect(grid.hasAttribute('data-banded')).toBe(false);
      expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
      cleanup();
    }
  });

  it('does not follow the fold in a sheet (D5)', () => {
    const document = structuredClone(base);
    const grid = structuredClone(withGrid(4, { fold: 'page' }).grid);
    const modal = document.modals[0];
    modal.components = [grid];
    const { container } = mount(document, duoBook, { kind: 'modal', id: modal.id }, 420);
    const inSheet = container.querySelector<HTMLElement>(`.sh-sheet [data-sel="node:${grid.id}"] .sh-grid`)!;
    expect(inSheet).toBeTruthy();
    expect(inSheet.hasAttribute('data-banded')).toBe(false);
    expect(inSheet.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
  });
});

describe('folded Duo, iPhone and iPad keep their layouts', () => {
  it('draws the same tracks for fold: page as for fold: container where no vertical hinge exists', () => {
    for (const name of ['iPhone', 'Duo folded', 'Duo open, upright', 'iPad upright', 'iPad sideways']) {
      const win = named(name);
      const page = withGrid(4, { fold: 'page' }), container = withGrid(4, { fold: 'container' });
      const asPage = gridOf(mount(page.document, win).container, page.gridId);
      const pageColumns = [asPage.getAttribute('data-columns'), asPage.style.gridTemplateColumns, asPage.hasAttribute('data-banded')];
      cleanup();
      const asContainer = gridOf(mount(container.document, win).container, container.gridId);
      expect([asContainer.getAttribute('data-columns'), asContainer.style.gridTemplateColumns, asContainer.hasAttribute('data-banded')], name).toEqual(pageColumns);
      expect(pageColumns[2], name).toBe(false);
      cleanup();
    }
  });
});


describe('S4: shortRow', () => {
  it('shares a short row, and with shortRow: leading leaves it at the track width', () => {
    const share = withGrid(3, { shortRow: 'share' });
    const shared = gridOf(mount(share.document, named('iPad sideways')).container, share.gridId).style.gridTemplateColumns.split(' ');
    expect(shared.map(part => +parseFloat(part).toFixed(3))).toEqual([1.333, 1.333, 1.333]);
    cleanup();
    const leading = withGrid(3, { shortRow: 'leading' });
    const grid = gridOf(mount(leading.document, named('iPad sideways')).container, leading.gridId);
    expect(grid.getAttribute('data-columns')).toBe('4');
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    expect(grid.querySelector<HTMLElement>('[data-sel="node:fold_tile_2"]')!.style.gridColumn).toBe('span 1');
  });
});
