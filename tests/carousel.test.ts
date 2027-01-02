// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { carouselCurrentPage, carouselLayout } from '../src/shared/composition/carousel-layout';
import { checkCarouselOptions } from '../src/shared/composition/carousel';
import type { CarouselInput } from '../src/shared/composition/carousel-layout';
import { CarouselTrack } from '../src/preview2/nodes/carousel/Track';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';

const vectors = JSON.parse(readFileSync('contract/corpus/carousel-layout.json', 'utf8')).cases as (CarouselInput & { name: string; expected: ReturnType<typeof carouselLayout>; currentAtMax: number })[];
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
