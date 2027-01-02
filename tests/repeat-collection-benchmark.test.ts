// @vitest-environment jsdom
import { performance } from 'node:perf_hooks';
import { expect, it, vi } from 'vitest';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { createElement, useContext } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { CarouselTrack } from '../src/preview2/nodes/carousel/Track';
const CollectionStrip = ({ props, children }: any) => createElement(RenderCtx.Provider, { value: context() }, createElement(CarouselTrack, { presentation: props.carousel, gap: 8, children }));
import { RepeatCollection } from '../src/preview2/nodes/repeat-collection';
import * as childrenModule from '../src/preview2/nodes/Children';
import { RenderCtx, SurfaceChildrenContext, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';

const item = (name: string) => ({ type: 'item' as const, path: [name] });
const literal = (value: string) => ({ type: 'literal' as const, value });
const props = { providerId: 'records', axis: 'vertical', spacing: { type: 'token', name: 's' }, layout: 'list', key: ['id'], limit: 500, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale', where: { type: 'exists', value: item('title') }, order: [{ value: item('rank'), kind: 'number', direction: 'ascending' }, { value: item('title'), kind: 'text', direction: 'ascending' }], sections: { by: item('group'), order: { type: 'first-seen' } } } as RepeatProps;
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `r${index}`, title: `Item ${index}`, rank: index % 7, group: `Group ${index % 20}` }));
const run = (count: number) => { const data = rows(count), store = new GenericOptimisticStore({ now: () => 0, later: () => () => {} }); for (let at = 0; at < 10; at++) store.commit({ target: { type: 'pipeline', sourceId: 'records', field: 'id', key: `r${at}` }, owner: { visualSite: `row-${at}`, controlKey: `row-${at}`, generation: 1 }, op: 'patch', value: { title: `Item ${at}` } }, undefined); const times: number[] = []; for (let index = 0; index < 11; index++) { const start = performance.now(); const result = evaluateRepeatCollection(props, store.project('records', data), { read: () => ({ status: 'unavailable' }) }); times.push(performance.now() - start); expect(result.rows).toHaveLength(count); expect(result.sections).toHaveLength(20); } times.sort((a, b) => a - b); return times[5]; };
it('G12: deterministic 250/500 counts and sub-3 scaling', () => { const small = run(250), large = run(500); console.log(`G12 250=${small.toFixed(3)}ms 500=${large.toFixed(3)}ms ratio=${(large / small).toFixed(3)}`); expect(large / small).toBeLessThan(3); });

const context = (): RenderContext => ({ mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => ({ id: 'search', type: 'string', initial: '', maxLength: 64 }), local: () => ({ type: 'string', value: '' }), run: () => {}, store: createSelectionStore(), previous: new Map() });
const geometry = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sh-scroll') ? 400 : 64; } });
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', { configurable: true, get() { return Number(this.getAttribute('data-index') ?? 0) * 64; } });
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.parentElement; } });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return this.classList.contains('sh-scroll') ? 50000 : 64; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('sh-scroll') ? 400 : 64; } });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('sh-scroll') || this.classList.contains('sh-carousel-track') || this.classList.contains('sh-carousel') ? 400 : 64; } });
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.getBoundingClientRect = function() { return { x: 0, y: 0, top: 0, left: 0, right: this.classList.contains('sh-scroll') ? 400 : 64, bottom: this.classList.contains('sh-scroll') ? 400 : 64, width: this.classList.contains('sh-scroll') ? 400 : 64, height: this.classList.contains('sh-scroll') ? 400 : 64, toJSON: () => ({}) }; };
};
const node = () => ({ id: 'repeat', title: 'Collection', type: 'repeat' as const, layout: { span: 1 }, props: { ...props, search: { stateId: 'search', placeholder: 'Search' }, swipeActions: { trailing: { actions: [{ id: 'mark', label: 'Mark', symbol: { type: 'sf-symbol' as const, name: 'checkmark', rendering: 'canonical' as const, unavailable: 'fallback' as const }, tone: 'neutral' as const, action: { type: 'back' as const } }] } }, checkable: { checked: { type: 'compare' as const, op: 'eq' as const, left: item('checked'), right: { type: 'literal' as const, value: true } }, label: item('title'), action: { type: 'back' as const } } }, children: [{ id: 'cell', title: 'Cell', type: 'row' as const, layout: { span: 1 }, props: { primary: { type: 'expr' as const, value: item('title') }, value: { type: 'literal' as const, value: '' }, accessory: 'none' as const, loadingText: 'Loading', unavailableText: 'Unavailable' } }] });
const fixedNode = node();
const real = (data: ReturnType<typeof rows>, ctx = context()) => createElement(RenderCtx.Provider, { value: ctx }, createElement('div', { className: 'sh-scroll' }, createElement(RepeatCollection, { node: fixedNode as never, answer: { state: 'ready', records: data } })));
const scrollRows = (view: ReturnType<typeof render>) => {
  const root = view.container.querySelector<HTMLElement>('.sh-scroll')!;
  const unpinned = view.container.querySelectorAll<HTMLElement>('[data-row-key]')[1]?.dataset.rowKey;
  expect(unpinned).toBeTruthy(); expect(unpinned).not.toBe('s:r0');
  fireEvent.scroll(root, { target: { scrollTop: 12000 } });
  expect(root.scrollTop).toBe(12000);
  expect(view.container.querySelector(`[data-row-key="${unpinned}"]`)).toBeNull();
  expect([...view.container.querySelectorAll<HTMLElement>('[data-cell-index]')].some(row => Number(row.dataset.cellIndex) > 100)).toBe(true);
};
it('G12: 500 rows in 20 sections mount only visible plus 12 and advance offscreen', () => {
  cleanup();
  geometry();
  const view = render(real(rows(500)));
  expect(view.container.querySelectorAll('.sh-repeat-row').length).toBeGreaterThan(0);
  expect(view.container.querySelectorAll('.sh-repeat-row').length).toBeLessThanOrEqual(19);
  expect(view.container.querySelector('[data-row-key="s:r0"]')).not.toBeNull();
  scrollRows(view);
  expect(view.container.querySelector('[data-row-key="s:r0"]')).toBeNull();
  view.unmount();
});
it('G12: a focused-only row stays pinned offscreen', () => {
  cleanup(); geometry();
  const view = render(real(rows(500)));
  const first = view.container.querySelector<HTMLElement>('[data-row-key="s:r0"] .sh-repeat-check')!;
  act(() => first.focus());
  expect(view.container.querySelector('[data-row-key="s:r0"] [data-repeat-swipe]')?.hasAttribute('data-open')).toBe(false);
  scrollRows(view);
  expect(document.activeElement).toBe(first);
  expect(view.container.querySelector('[data-row-key="s:r0"]')).not.toBeNull();
  view.unmount();
});
it('G12: an open-swipe-only row stays pinned offscreen without focus', () => {
  cleanup(); geometry();
  const view = render(real(rows(500)));
  const swipe = view.container.querySelector<HTMLElement>('[data-row-key="s:r0"] [data-repeat-swipe]')!;
  fireEvent(swipe, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 10 }));
  fireEvent(swipe, new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 10 }));
  fireEvent(swipe, new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 10 }));
  expect(swipe.getAttribute('data-open')).toBe('trailing');
  expect(swipe.contains(document.activeElement)).toBe(false);
  scrollRows(view);
  expect(view.container.querySelector('[data-row-key="s:r0"] [data-repeat-swipe]')?.getAttribute('data-open')).toBe('trailing');
  expect(view.container.querySelector('[data-row-key="s:r0"]')?.contains(document.activeElement)).toBe(false);
  view.unmount();
});
it('G12: typing preserves the input DOM node and mounts only visible plus 12', () => {
  cleanup();
  geometry();
  const view = render(real(rows(500))), input = view.getByLabelText('Search');
  fireEvent.change(input, { target: { value: 'x' } });
  expect(view.getByLabelText('Search')).toBe(input); expect(view.container.querySelectorAll('.sh-repeat-row').length).toBeLessThanOrEqual(19);
  view.unmount();
});
it('G12: one-record change renders one cell', () => {
  geometry();
  const data = rows(500), ctx = context(), original = childrenModule.Children;
  const spy = vi.spyOn(childrenModule, 'Children').mockImplementation(args => { rendered++; return original(args); });
  let rendered = 0;
  const noSort = { ...fixedNode, props: { ...fixedNode.props, order: undefined } };
  const draw = (records: typeof data) => createElement(RenderCtx.Provider, { value: ctx }, createElement('div', { className: 'sh-scroll' }, createElement(RepeatCollection, { node: noSort as never, answer: { state: 'ready', records } })));
  const view = render(draw(data)); rendered = 0;
  const next = data.map((row, at) => at === 0 ? { ...row, title: 'changed' } : row);
  view.rerender(draw(next));
  expect(rendered).toBe(1);
  spy.mockRestore(); view.unmount();
});
it('G12: 500-item carousel mounts at most three pages', () => {
  geometry();
  const carousel = { sizing: { type: 'width' as const, minItemWidth: 160, maxItemWidth: 240 }, snap: 'page' as const, rows: 1 };
  const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 500 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) }));
  const track = view.container.querySelector<HTMLElement>('.sh-carousel-track')!;
  const per = Number(track.dataset.per);
  expect(per).toBeGreaterThanOrEqual(1); expect(per).toBe(2);
  expect(track.querySelectorAll(':scope > div')).toHaveLength(2 * per);
  fireEvent.scroll(track, { target: { scrollLeft: 2 * track.clientWidth } });
  expect(track.scrollLeft).toBe(2 * track.clientWidth);
  expect(track.querySelectorAll(':scope > div')).toHaveLength(3 * per);
  expect(track.querySelector('[data-cell]')?.textContent).toBe(String(per));
  expect(track.querySelectorAll(':scope > div').length).toBeLessThanOrEqual(3 * per);
  view.unmount();
});
it('G12: a nonvirtualized carousel keeps the current page aligned to its mounted items', () => {
  geometry();
  const carousel = { sizing: { type: 'width' as const, minItemWidth: 160, maxItemWidth: 240 }, snap: 'page' as const, rows: 1 };
  const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 20 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) }));
  const track = view.container.querySelector<HTMLElement>('.sh-carousel-track')!;
  fireEvent.scroll(track, { target: { scrollLeft: track.clientWidth } });
  expect([...track.querySelectorAll<HTMLElement>(':scope > [data-current]')].map(item => item.textContent)).toEqual(['2', '3']);
  view.unmount();
});
it('G12: a 15-page carousel keeps individually selectable pill indicators', () => {
  cleanup(); geometry();
  const carousel = { sizing: { type: 'width' as const, minItemWidth: 160, maxItemWidth: 240 }, snap: 'page' as const, rows: 1, indicator: 'pill-dots' as const };
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(450);
  const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 30 }, (_, at) => createElement('div', { key: at }, String(at))) }));
  const track = view.container.querySelector<HTMLElement>('.sh-carousel-track')!;
  const scroll = vi.fn();
  track.scrollTo = scroll;
  const indicators = view.container.querySelector('.sh-carousel-indicator')!;
  expect(indicators.hasAttribute('data-pill')).toBe(true);
  expect(indicators.querySelectorAll('button')).toHaveLength(15);
  expect(indicators.querySelectorAll('button i')).toHaveLength(15);
  expect(view.getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(view.getByRole('button', { name: 'Page 8' }));
  expect(scroll).toHaveBeenLastCalledWith({ left: 7 * 458, behavior: 'smooth' });
  expect(indicators.querySelectorAll('[aria-current]')).toHaveLength(1);
  expect(view.getByRole('button', { name: 'Page 8' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(view.getByRole('button', { name: 'Page 15' }));
  expect(scroll).toHaveBeenLastCalledWith({ left: 14 * 458, behavior: 'smooth' });
  expect(view.getByRole('button', { name: 'Page 15' }).getAttribute('aria-current')).toBe('page');
  view.unmount();
});
it('G12: a scaled iPad carousel fits six 160-point cards in a 1162-point viewport', () => {
  geometry();
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')!;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('sh-carousel-track') || this.classList.contains('sh-carousel') ? 1162 : original.get!.call(this); } });
  try {
    const carousel = { sizing: { type: 'width' as const, minItemWidth: 160, maxItemWidth: 240 }, snap: 'page' as const, rows: 1 };
    const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 30 }, (_, at) => createElement('div', { key: at }, String(at))) }));
    const track = view.container.querySelector<HTMLElement>('.sh-carousel-track')!;
    expect(track.dataset.per).toBe('6');
    expect(track.style.gridAutoColumns).toBe('187px');
    view.unmount();
  } finally { Object.defineProperty(HTMLElement.prototype, 'clientWidth', original); }
});
it('G12: a 100-item inline boundary hides Load More and shows the truncation text', () => {
  cleanup();
  const count = 100, data = rows(count), ctx = context();
  const collection = { ...fixedNode, props: { ...fixedNode.props, limit: undefined, sections: undefined, checkable: undefined, swipeActions: undefined, loadMore: { trigger: 'near-end' as const }, truncatedText: 'Limit reached' } };
  const view = render(createElement(RenderCtx.Provider, { value: ctx }, createElement('div', { className: 'sh-column' }, createElement('div', { className: 'sh-node', 'data-type': 'repeat' }, createElement(RepeatCollection, { node: collection as never, answer: { state: 'ready', records: data, next: 'ready' } })), createElement('div', { className: 'sh-node', 'data-type': 'repeat' }))));
  expect(view.container.querySelectorAll('.sh-repeat-row')).toHaveLength(count);
  expect(view.queryByRole('button', { name: 'Load More' })).toBeNull();
  expect(view.getByText('Limit reached')).toBeTruthy();
  view.unmount();
});
it('G12: a 200-item paged boundary hides Load More and shows the truncation text', () => {
  cleanup();
  const count = 200, data = rows(count), ctx = context();
  const collection = { ...fixedNode, props: { ...fixedNode.props, limit: undefined, sections: undefined, checkable: undefined, swipeActions: undefined, loadMore: { trigger: 'near-end' as const }, truncatedText: 'Limit reached' } };
  const view = render(createElement(RenderCtx.Provider, { value: ctx }, createElement(SurfaceChildrenContext.Provider, { value: [collection as never] }, createElement('div', { className: 'sh-column' }, createElement('div', { className: 'sh-node', 'data-type': 'repeat' }, createElement(RepeatCollection, { node: collection as never, answer: { state: 'ready', records: data, next: 'ready' } }))))));
  expect(view.container.querySelectorAll('.sh-repeat-row')).toHaveLength(count);
  expect(view.queryByRole('button', { name: 'Load More' })).toBeNull();
  expect(view.getByText('Limit reached')).toBeTruthy();
  view.unmount();
});
it('keyless and patch-only rows never collapse; Undo restores an uncollapsed row', () => {
  cleanup();
  geometry();
  const data = [{ id: 'r0', title: 'Item', rank: 0, group: 'A' }, { id: null, title: 'Keyless', rank: 1, group: 'A' }] as never;
  const view = render(real(data));
  expect(view.container.querySelector('[data-row-key="#1"]')?.hasAttribute('data-removing')).toBe(false);
  fireEvent.click(view.container.querySelector('[data-row-key="s:r0"] .sh-repeat-check')!);
  expect(view.container.querySelector('[data-row-key="s:r0"]')?.hasAttribute('data-removing')).toBe(false);
  view.unmount();
  const removal = { ...fixedNode, props: { ...fixedNode.props, checkable: { ...fixedNode.props.checkable, action: { type: 'sequence', steps: [{ type: 'call-service', domain: 'demo', service: 'remove', optimistic: [{ target: { type: 'pipeline-item', sourceId: 'records', key: { field: 'id', value: item('id') } }, op: 'remove' }] }] } } } };
  const ctx = context(), draw = (removed: string[]) => createElement(RenderCtx.Provider, { value: ctx }, createElement('div', { className: 'sh-scroll' }, createElement(RepeatCollection, { node: removal as never, answer: { state: 'ready', records: data, removedKeys: removed } })));
  const second = render(draw(['s:r0'])); fireEvent.click(second.container.querySelector('[data-row-key="s:r0"] .sh-repeat-check')!);
  expect(second.container.querySelector('[data-row-key="s:r0"]')?.hasAttribute('data-removing')).toBe(true);
  second.rerender(draw([])); expect(second.container.querySelector('[data-row-key="s:r0"]')?.hasAttribute('data-removing')).toBe(false);
  second.unmount();
});
