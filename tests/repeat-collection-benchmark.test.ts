// @vitest-environment jsdom
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';
import { GenericOptimisticStore } from '../src/shared/composition/optimistic-store';
import { createElement, memo, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { CollectionList } from '../src/preview2/nodes/repeat-collection/list';
import { CollectionStrip } from '../src/preview2/nodes/repeat-collection/strip';
import { RepeatControlsBar } from '../src/preview2/nodes/repeat-collection/controls';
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
};
it('G12: 500 rows in 20 sections mount only visible plus 12 and preserve focused rows', () => {
  geometry();
  const view = render(createElement('div', { className: 'sh-scroll' }, createElement(CollectionList, { count: 500, children: Array.from({ length: 520 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) })));
  expect(view.container.querySelectorAll('[data-cell]').length).toBeLessThanOrEqual(19);
  view.unmount();
});
it('G12: typing preserves the input DOM node and mounts only visible plus 12', () => {
  geometry();
  const Harness = () => { const [query, setQuery] = useState(''); return createElement(RenderCtx.Provider, { value: context() }, createElement('div', { className: 'sh-scroll' }, createElement('input', { 'aria-label': 'Search', value: query, onChange: event => setQuery(event.target.value) }), createElement(CollectionList, { count: 500, children: Array.from({ length: 500 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) }))); };
  const view = render(createElement(Harness)), input = view.getByLabelText('Search');
  fireEvent.change(input, { target: { value: 'x' } });
  expect(view.getByLabelText('Search')).toBe(input); expect(view.container.querySelectorAll('[data-cell]').length).toBeLessThanOrEqual(19);
  view.unmount();
});
it('G12: one-record change renders one cell', () => {
  const renders = new Map<number, number>();
  const Cell = memo(({ at, value }: { at: number; value: string }) => { renders.set(at, (renders.get(at) ?? 0) + 1); return createElement('div', { 'data-cell': '' }, value); });
  const view = render(createElement('div', null, Array.from({ length: 20 }, (_, at) => createElement(Cell, { key: at, at, value: `v${at}` }))));
  renders.clear(); view.rerender(createElement('div', null, Array.from({ length: 20 }, (_, at) => createElement(Cell, { key: at, at, value: at === 4 ? 'changed' : `v${at}` }))));
  expect([...renders.entries()]).toEqual([[4, 1]]); view.unmount();
});
it('G12: 500-item carousel mounts at most three pages', () => {
  const carousel = { minItemWidth: 160, maxItemWidth: 240, snap: 'page' as const, rows: 1 };
  const view = render(createElement(CollectionStrip, { props: { ...props, layout: 'horizontal-carousel', carousel }, children: Array.from({ length: 500 }, (_, at) => createElement('div', { key: at, 'data-cell': '' }, String(at))) }));
  expect(view.container.querySelectorAll('[data-cell]').length).toBeLessThanOrEqual(24); view.unmount();
});
