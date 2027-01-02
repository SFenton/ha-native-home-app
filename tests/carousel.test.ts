// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { carouselCurrentPage, carouselLayout } from '../src/shared/composition/carousel-layout';
import { checkCarouselOptions } from '../src/shared/composition/carousel';
import type { CarouselInput } from '../src/shared/composition/carousel-layout';
import { CarouselTrack } from '../src/preview2/nodes/carousel/Track';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';

const vectors = JSON.parse(readFileSync('contract/corpus/carousel-layout.json', 'utf8')).cases as (CarouselInput & { name: string; expected: ReturnType<typeof carouselLayout>; currentAtMax: number })[];
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const context = (): RenderContext => ({ mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => undefined, local: () => undefined, run: () => {}, previous: new Map(), store: createSelectionStore() });
const presentation = { sizing: { type: 'count' as const, compact: 2, regular: 2 }, snap: 'page' as const, indicator: 'pill-dots' as const };
const cell = (id: string, index: number, height = 40) => createElement('div', { key: id, 'data-index': index, 'data-height': height }, id);
const draw = (ids: string[], heights: number[] = [], staticPages = false) => createElement(RenderCtx.Provider, { value: context() }, createElement(CarouselTrack, { presentation: staticPages ? { ...presentation, sizing: { type: 'page' } } : presentation, gap: 8, ids, staticPages, children: ids.map((id, index) => cell(id, index, heights[index] ?? 40)) }));
function geometry() {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    const index = Number(this.querySelector<HTMLElement>('[data-index]')?.dataset.index ?? this.dataset.index ?? 0);
    const track = this.closest<HTMLElement>('[data-carousel-track]');
    const cellWidth = track?.dataset.per === '1' ? 400 : 196;
    const left = this.classList.contains('sh-carousel-cell') ? index * (cellWidth + 8) - (track?.scrollLeft ?? 0) : 0;
    const width = this.classList.contains('sh-carousel-cell') ? cellWidth : 400;
    const height = Number(this.querySelector<HTMLElement>('[data-height]')?.dataset.height ?? this.dataset.height ?? 0);
    return { x: left, y: 0, left, right: left + width, top: 0, bottom: height, width, height, toJSON: () => ({}) };
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn(function(this: HTMLElement, options: ScrollToOptions) { this.scrollLeft = options.left ?? 0; }) });
}
it('matches every shared geometry vector and the explicit last-page tie', () => {
  for (const vector of vectors) {
    const geometry = carouselLayout(vector);
    expect(geometry, vector.name).toEqual(vector.expected);
    expect(carouselCurrentPage(geometry.maxOffset, geometry), vector.name).toBe(vector.currentAtMax);
  }
  expect(vectors.filter(vector => vector.name.startsWith('370')).map(vector => vector.expected.pageStops)).toEqual([[0, 378, 756], [0, 338, 676], [0, 306, 612]]);
  expect(vectors.find(vector => vector.name === 'item-snap-fit')?.expected.pageCount).toBe(1);
});
it('refuses paging-only options and invalid sizing at their shared pointers', () => {
  expect(checkCarouselOptions({ sizing: { type: 'page' }, snap: 'item', rows: 2 }, '/props')).toEqual([{ code: 'invalid_combination', pointer: '/props/snap' }, { code: 'invalid_combination', pointer: '/props/rows' }]);
  expect(checkCarouselOptions({ sizing: { type: 'page' }, snap: 'page' }, '/carousel', true)).toEqual([{ code: 'invalid_combination', pointer: '/carousel/sizing/type' }]);
});
it('uses round 44-point edge buttons, keyboard navigation and an isolated indicator click', () => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 744; } });
  const context = { mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => undefined, local: () => undefined, run: () => {}, previous: new Map(), store: createSelectionStore() } as RenderContext;
  const bubble = { calls: 0 };
  const view = render(createElement(RenderCtx.Provider, { value: context }, createElement('div', { onClick: () => { bubble.calls++; } }, createElement(CarouselTrack, { presentation: { sizing: { type: 'count', compact: 6, regular: 9 }, snap: 'page', indicator: 'pill-dots', buttons: 'regular-width', buttonPlacement: 'edges' }, gap: 8, children: Array.from({ length: 24 }, (_, i) => createElement('span', { key: i }, String(i))) }))));
  const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  const next = view.getByRole('button', { name: 'Next page' });
  expect(next.className).toContain('sh-carousel-button');
  expect(view.container.querySelector('[data-carousel-chrome]')).not.toBeNull();
  fireEvent.click(view.getByRole('slider'));
  expect(bubble.calls).toBe(0);
  fireEvent.keyDown(track, { key: 'End' });
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('3');
  fireEvent.keyDown(track, { key: 'Home' });
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('1');
  track.dir = 'rtl';
  fireEvent.keyDown(track, { key: 'ArrowLeft' });
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('2');
  expect(readFileSync('src/preview2/nodes/carousel/carousel.css', 'utf8')).toMatch(/width: 44px; height: 44px;[\s\S]*border-radius: 50%/);
  expect(readFileSync('src/preview2/nodes/carousel/carousel.css', 'utf8')).toMatch(/div\.sh-carousel \{[^}]*display: block/);
  expect(readFileSync('src/preview2/nodes/carousel/carousel.css', 'utf8')).toMatch(/div\.sh-carousel-footer \{[^}]*width: 100%/);
});
it('scrolls a retained keyed anchor to its new page and falls back to the nearest earlier static page', () => {
  geometry();
  const view = render(draw(['a', 'b', 'c', 'd', 'e', 'f']));
  const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  fireEvent.keyDown(track, { key: 'ArrowRight' });
  view.rerender(draw(['x', 'y', 'a', 'b', 'c', 'd']));
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('3');
  expect(track.scrollLeft).toBe(816);
  view.unmount();
  const staticView = render(draw(['a', 'b', 'c'], [], true));
  const staticTrack = staticView.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  fireEvent.keyDown(staticTrack, { key: 'ArrowRight' });
  expect(staticView.getByRole('slider').getAttribute('aria-valuenow')).toBe('2');
  staticView.rerender(draw(['a', 'c'], [], true));
  expect(staticView.getByRole('slider').getAttribute('aria-valuenow')).toBe('1');
  expect(staticTrack.scrollLeft).toBe(0);
});
it('falls back to the nearest earlier visible page when the last static page is hidden', () => {
  geometry();
  const view = render(draw(['a', 'b', 'c'], [], true));
  const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  fireEvent.keyDown(track, { key: 'End' });
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('3');
  expect(track.scrollLeft).toBe(816);
  view.rerender(draw(['a', 'b'], [], true));
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('2');
  expect(track.querySelector('[data-current]')?.textContent).toBe('b');
  expect(track.scrollLeft).toBe(408);
});
it('remeasures downward up to 100 items and measures the first 100 virtual items immediately', () => {
  geometry();
  const callbacks = new Set<() => void>();
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { callbacks.add(callback); } observe() {} disconnect() {} });
  const view = render(draw(['a', 'b', 'c'], [100, 80, 60]));
  const root = view.container.querySelector<HTMLElement>('.sh-carousel')!;
  expect(root.style.getPropertyValue('--carousel-height')).toBe('100px');
  view.rerender(draw(['a', 'b', 'c'], [40, 30, 20]));
  act(() => callbacks.forEach(callback => callback()));
  expect(root.style.getPropertyValue('--carousel-height')).toBe('40px');
  view.unmount();
  const ids = Array.from({ length: 120 }, (_, index) => `r${index}`);
  const heights = ids.map((_, index) => index === 4 ? 140 : 40);
  const virtual = render(draw(ids, heights));
  expect(virtual.container.querySelector<HTMLElement>('.sh-carousel')!.style.getPropertyValue('--carousel-height')).toBe('140px');
  expect(virtual.container.querySelector('[data-carousel-measure="4"]')).not.toBeNull();
  vi.unstubAllGlobals();
});
it('remeasures the tail of the first 100 virtual items after navigating beyond them', () => {
  geometry();
  const callbacks = new Set<() => void>();
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { callbacks.add(callback); } observe() {} disconnect() {} });
  try {
    const ids = Array.from({ length: 120 }, (_, index) => `r${index}`);
    const heights = ids.map(() => 40);
    const view = render(draw(ids, heights));
    const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
    const root = view.container.querySelector<HTMLElement>('.sh-carousel')!;
    fireEvent.keyDown(track, { key: 'End' });
    expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('60');
    expect(root.style.getPropertyValue('--carousel-height')).toBe('40px');
    expect(view.container.querySelector('[data-carousel-measure="99"]')).not.toBeNull();
    expect(track.querySelector('[data-index="99"]')).toBeNull();
    heights[99] = 200;
    view.rerender(draw(ids, heights));
    expect(root.style.getPropertyValue('--carousel-height')).toBe('40px');
    act(() => callbacks.forEach(callback => callback()));
    expect(root.style.getPropertyValue('--carousel-height')).toBe('200px');
  } finally {
    vi.unstubAllGlobals();
  }
});
it('does not add a virtual leading spacer twice to measured stops', () => {
  geometry();
  const ids = Array.from({ length: 120 }, (_, index) => `r${index}`);
  const view = render(draw(ids));
  const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  fireEvent.keyDown(track, { key: 'ArrowRight' });
  expect(track.scrollLeft).toBe(408);
  fireEvent.keyDown(track, { key: 'ArrowRight' });
  expect(track.scrollLeft).toBe(816);
  fireEvent.keyDown(track, { key: 'ArrowRight' });
  expect(track.scrollLeft).toBe(1224);
});
it('reserves the short final page and peek so its exact stop is reachable', () => {
  geometry();
  const renderTrack = (peek = 0) => createElement(RenderCtx.Provider, { value: context() }, createElement(CarouselTrack, { presentation: { ...presentation, peek }, gap: 8, ids: ['a', 'b', 'c'], children: ['a', 'b', 'c'].map((id, index) => cell(id, index)) }));
  const view = render(renderTrack());
  const track = view.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  expect(track.style.paddingInlineEnd).toBe('204px');
  fireEvent.keyDown(track, { key: 'End' });
  expect(track.scrollLeft).toBe(408);
  expect(view.getByRole('slider').getAttribute('aria-valuenow')).toBe('2');
  view.rerender(renderTrack(32));
  expect(track.style.paddingInlineEnd).toBe('224px');
  expect(track.scrollLeft).toBe(368);
  view.unmount();
  const ids = Array.from({ length: 101 }, (_, index) => `r${index}`);
  const virtual = render(draw(ids));
  const virtualTrack = virtual.container.querySelector<HTMLElement>('[data-carousel-track]')!;
  fireEvent.keyDown(virtualTrack, { key: 'End' });
  expect(virtualTrack.style.paddingInlineEnd).toBe('204px');
  expect(virtualTrack.scrollLeft).toBe(20400);
});
