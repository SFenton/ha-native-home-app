// @vitest-environment jsdom
import { performance } from 'node:perf_hooks';
import { expect, it, vi } from 'vitest';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { createElement, useContext } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { CollectionStrip } from '../src/preview2/nodes/repeat-collection/strip';
import { RepeatCollection } from '../src/preview2/nodes/repeat-collection';
import * as childrenModule from '../src/preview2/nodes/Children';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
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
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('sh-scroll') ? 400 : 64; } });
  HTMLElement.prototype.getBoundingClientRect = function() { return { x: 0, y: 0, top: 0, left: 0, right: this.classList.contains('sh-scroll') ? 400 : 64, bottom: this.classList.contains('sh-scroll') ? 400 : 64, width: this.classList.contains('sh-scroll') ? 400 : 64, height: this.classList.contains('sh-scroll') ? 400 : 64, toJSON: () => ({}) }; };
};
const node = () => ({ id: 'repeat', title: 'Collection', type: 'repeat' as const, layout: { span: 1 }, props: { ...props, search: { stateId: 'search', placeholder: 'Search' }, swipeActions: { trailing: { actions: [{ id: 'mark', label: 'Mark', symbol: { type: 'sf-symbol' as const, name: 'checkmark', rendering: 'canonical' as const, unavailable: 'fallback' as const }, tone: 'neutral' as const, action: { type: 'back' as const } }] } }, checkable: { checked: { type: 'compare' as const, op: 'eq' as const, left: item('checked'), right: { type: 'literal' as const, value: true } }, label: item('title'), action: { type: 'back' as const } } }, children: [{ id: 'cell', title: 'Cell', type: 'row' as const, layout: { span: 1 }, props: { primary: { type: 'expr' as const, value: item('title') }, value: { type: 'literal' as const, value: '' }, accessory: 'none' as const, loadingText: 'Loading', unavailableText: 'Unavailable' } }] });
const fixedNode = node();
const real = (data: ReturnType<typeof rows>, ctx = context()) => createElement(RenderCtx.Provider, { value: ctx }, createElement('div', { className: 'sh-scroll' }, createElement(RepeatCollection, { node: fixedNode as never, answer: { state: 'ready', records: data } })));
it('G12: 500 rows in 20 sections mount only visible plus 12 and preserve focused rows', () => {
  cleanup();
  geometry();
  const view = render(real(rows(500)));
  expect(view.container.querySelectorAll('.sh-repeat-row').length).toBeGreaterThan(0);
  expect(view.container.querySelectorAll('.sh-repeat-row').length).toBeLessThanOrEqual(19);
  const first = view.container.querySelector<HTMLElement>('[data-row-key="s:r0"] .sh-repeat-check')!;
  act(() => first.focus());
  const actions = view.container.querySelector<HTMLElement>('[data-row-key="s:r0"] .sh-repeat-actions')!;
  act(() => actions.focus());
  expect(view.container.querySelector('[data-row-key="s:r0"] [data-repeat-swipe]')?.getAttribute('data-open')).toBe('trailing');
  const root = view.container.querySelector<HTMLElement>('.sh-scroll')!;
  fireEvent.scroll(root, { target: { scrollTop: 12000 } });
  expect(view.container.querySelector('[data-row-key="s:r0"]')).not.toBeNull();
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
  const carousel = { minItemWidth: 160, maxItemWidth: 240, snap: 'page' as const, rows: 1 };
  const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 500 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) }));
  expect(view.container.querySelectorAll('.sh-repeat-strip-track > div').length).toBeLessThanOrEqual(3 * 8); view.unmount();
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
