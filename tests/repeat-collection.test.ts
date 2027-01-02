// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElement, useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import { repeatChildRole, repeatHost } from '../src/shared/composition/repeat-collection';
import { w08Records, w08Story } from '../src/preview2/fixtures/w08-story';
import { collectionColumns } from '../src/preview2/nodes/repeat-collection/grid';
import { RepeatCollection } from '../src/preview2/nodes/repeat-collection';
import { RepeatControlsBar } from '../src/preview2/nodes/repeat-collection/controls';
import { RepeatNode as RepeatRenderer } from '../src/preview2/nodes/repeat';
import { RenderCtx, SurfaceChildrenContext, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import type { CompositionNode, RepeatNode, RepeatProps } from '../src/shared/composition/schema';
import type { LocalField } from '../src/shared/composition/shell';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { runRepeatEvaluation } from '../scripts/repeat-collection-evaluation-runner';
import { searchField, searchWhere } from '../src/workspace2/repeat-collection/ControlRows';

const literal = (value: string) => ({ type: 'literal' as const, value });
const item = (name: string) => ({ type: 'item' as const, path: [name] });
const base = { providerId: 'records', axis: 'vertical', spacing: { type: 'token', name: 's' }, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale' } as const;
const fixtureList = () => w08Story().document.pages[0].components[0] as RepeatNode;
const carousel = () => w08Story().document.pages[2].components[0] as RepeatNode;
const scrollingCollection = (): CompositionNode => ({ id: 'other', title: 'Other', type: 'collection', layout: { span: 1 }, props: { providerId: 'records', template: 'rows', loadingText: 'Loading', emptyText: 'Empty' } });
const boundary = (node: RepeatNode, siblings: CompositionNode[], count: number) => {
  const context: RenderContext = { mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => undefined, local: () => undefined, run: () => {}, store: createSelectionStore(), previous: new Map() };
  const data = Array.from({ length: count }, (_, index) => ({ id: `row-${index}`, title: `Item ${index + 1}`, group: 'Alpha' }));
  const result = render(createElement(RenderCtx.Provider, { value: context }, createElement(SurfaceChildrenContext.Provider, { value: siblings }, createElement(RepeatCollection, { node, answer: { state: 'ready', records: data, next: 'ready' } }))));
  return result;
};
describe('repeat collection', () => {
  it('names the header independently of a placeholder', () => {
    expect(repeatChildRole({ sections: { header: true } }, 1)).toBe('header');
    expect(repeatChildRole({ placeholder: {}, sections: { header: true } }, 1)).toBe('placeholder');
    expect(repeatChildRole({ placeholder: {}, sections: { header: true } }, 2)).toBe('header');
  });
  it('deduplicates NFC keys at the first position and keeps the latest value', () => {
    const props = { ...base, layout: 'list', key: ['id'] } as RepeatProps;
    const result = evaluateRepeatCollection(props, [{ id: 'e\u0301', title: 'old' }, { id: 'b' }, { id: 'é', title: 'new' }], { read: () => ({ status: 'unavailable' }) });
    expect(result.rows.map(row => row.row)).toEqual([{ id: 'é', title: 'new' }, { id: 'b' }]);
  });
  it('groups and numbers empty declared sections', () => {
    const props = { ...base, layout: 'list', key: ['id'], sections: { by: item('group'), order: { type: 'declared' }, values: [{ key: 'A', title: 'First' }, { key: 'B', title: 'Second' }], showEmpty: true } } as RepeatProps;
    const result = evaluateRepeatCollection(props, [{ id: '1', group: 'B' }], { read: () => ({ status: 'unavailable' }) });
    expect(result.sections.map(section => [section.title, section.count, section.index])).toEqual([['First', 0, 0], ['Second', 1, 1]]);
  });
  it('sorts missing values last in both directions', () => {
    const rows = [{ id: '1', title: null }, { id: '2', title: 'A' }];
    for (const direction of ['ascending', 'descending'] as const) {
      const result = evaluateRepeatCollection({ ...base, layout: 'list', key: ['id'], order: [{ value: item('title'), kind: 'text', direction }] } as RepeatProps, rows, { read: () => ({ status: 'unavailable' }) });
      expect(result.rows[0].row).toEqual({ id: '2', title: 'A' });
    }
  });
  it('uses the shared grid formula', () => {
    expect(collectionColumns(390, 160, 1, 4, 8)).toBe(2);
    expect(collectionColumns(390, 160, 2, 4, 8, 3)).toBe(1);
  });
  it('compiles the isolated story and emits the capability', () => {
    expect(compileCompositionDocument(w08Story().document).capabilities).toContain('sh.repeat-collection@1');
  });
  it('matches all collection evaluation cases', () => {
    const directory = path.resolve(import.meta.dirname, '../contract/corpus/evaluation');
    for (const name of readdirSync(directory).filter(name => name.startsWith('repeat-collection-'))) {
      const entry = JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
      expect(runRepeatEvaluation(entry), name).toEqual(entry.expected);
    }
  });
  it('reports active search and no-match without sections, but never sort-only', () => {
    const props = { ...base, layout: 'list', key: ['id'], search: { stateId: 'search', placeholder: 'Search' }, sort: { stateId: 'sort', label: 'Sort' } } as RepeatProps;
    const result = evaluateRepeatCollection(props, [], { read: () => ({ status: 'unavailable' }), localState: { search: 'query' } }, { phase: 'ready' });
    expect(result.active).toBe(true); expect(result.noMatch).toBe(true);
    const sort = evaluateRepeatCollection(props, [], { read: () => ({ status: 'unavailable' }), localState: { sort: 'name' } }, { phase: 'ready' });
    expect(sort.active).toBe(false); expect(sort.noMatch).toBe(false);
  });
  it('finds nonstandard string fields and preserves existing filters', () => {
    const shape = { kind: 'array' as const, of: { kind: 'object' as const, fields: { score: { shape: { kind: 'number' as const } }, description: { shape: { kind: 'string' as const } } } } };
    expect(searchField(shape)).toBe('description');
    const existing = { type: 'exists' as const, value: item('score') };
    const where = searchWhere({ ...base, where: existing } as RepeatProps, 'description', 'search');
    expect(where).toMatchObject({ type: 'all', of: [existing, { type: 'any' }] });
  });
  it('maps grouped row surrounds to the sheet cell rather than the dark page ground', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../src/preview2/nodes/repeat-collection/repeat-collection.css'), 'utf8');
    const sheet = readFileSync(path.resolve(import.meta.dirname, '../src/preview2/preview2.css'), 'utf8');
    expect(css).toMatch(/\.sh-repeat-collection\[data-style="inset-grouped"\]\{--repeat-card:var\(--sheet-cell,#1c1c1e\)/);
    expect(css).toMatch(/\.sh-repeat-collection\[data-style="inset-grouped"\] \.sh-repeat-row \.sh-row\{background:transparent;border-radius:0\}/);
    expect(sheet).toMatch(/\.sh-sheet\[data-appearance=light\]\s*\{[^}]*--sheet-cell: #fff/);
    expect(sheet).toMatch(/\.sh-sheet\[data-appearance=dark\]\s*\{[^}]*--sheet-cell: #2C2C2E/);
  });
  it('uses page host for a list plus a carousel repeat and does not truncate at 100', () => {
    cleanup();
    const node = fixtureList(), siblings = [node, carousel()];
    node.props = { ...node.props, sections: undefined, search: undefined, filters: undefined, sort: undefined, where: undefined, limit: undefined, truncatedText: 'Limit reached' };
    expect(repeatHost({ children: siblings }, node)).toBe('page');
    const view = boundary(node, siblings, 100);
    expect(view.container.querySelectorAll('.sh-repeat-row')).toHaveLength(100);
    expect(view.queryByRole('button', { name: 'Load More' })).not.toBeNull();
    expect(view.queryByText('Limit reached')).toBeNull();
    view.unmount();
  });
  it('uses inline host for a list plus a scrolling collection and truncates at 100', () => {
    cleanup();
    const node = fixtureList(), siblings = [node, scrollingCollection()];
    node.props = { ...node.props, sections: undefined, search: undefined, filters: undefined, sort: undefined, where: undefined, limit: undefined, truncatedText: 'Limit reached' };
    expect(repeatHost({ children: siblings }, node)).toBe('inline');
    const view = boundary(node, siblings, 100);
    expect(view.container.querySelectorAll('.sh-repeat-row')).toHaveLength(100);
    expect(view.queryByRole('button', { name: 'Load More' })).toBeNull();
    expect(view.getByText('Limit reached')).toBeTruthy();
    view.unmount();
  });
  it('uses inline host for a list with foldSide and truncates at 100', () => {
    cleanup();
    const node = fixtureList(), siblings = [node];
    node.layout = { ...node.layout, foldSide: 'leading' };
    node.props = { ...node.props, sections: undefined, search: undefined, filters: undefined, sort: undefined, where: undefined, limit: undefined, truncatedText: 'Limit reached' };
    expect(repeatHost({ children: siblings }, node)).toBe('inline');
    const view = boundary(node, siblings, 100);
    expect(view.container.querySelectorAll('.sh-repeat-row')).toHaveLength(100);
    expect(view.queryByRole('button', { name: 'Load More' })).toBeNull();
    expect(view.getByText('Limit reached')).toBeTruthy();
    view.unmount();
  });
  it('matches the home and light-sheet repeat configurations, including controls and sections', () => {
    const story = w08Story().document, home = story.pages[0].components[0] as RepeatNode, sheet = story.modals[0], list = sheet.components[0] as RepeatNode;
    expect(sheet.title).toBe('Collection'); expect(sheet.presentation.appearance).toBe('system');
    expect(list.props).toEqual(home.props);
    expect(list.props.sections).toMatchObject({ by: item('group'), showCount: true });
    expect(list.props.search).toBeDefined(); expect(list.props.filters).toBeDefined(); expect(list.props.sort).toBeDefined(); expect(list.props.where).toBeDefined(); expect(list.props.noMatchText).toBe('No matches');
  });
  it('uses the declared initial sort and Native fixture ids for the home list and only resets when no rows match', () => {
    cleanup();
    const story = w08Story().document, node = story.pages[0].components[0] as RepeatNode;
    const context = (localState: Record<string, string>): RenderContext => ({
      mode: 'use', env: { read: () => ({ status: 'unavailable' }), localState }, house: {}, overlay: { entities: {}, local: {} },
      field: id => story.localState?.find(field => field.id === id), local: id => { const field = story.localState?.find(field => field.id === id); return field ? { type: field.type === 'boolean' ? 'boolean' : 'string', value: localState[id] ?? field.initial } as import('../src/shared/composition/shell').LocalValue : undefined; },
      records: { sources: story.dataSources, use: w08Records }, run: () => {}, store: createSelectionStore(), previous: new Map(),
    });
    const draw = (localState: Record<string, string> = {}) => createElement(RenderCtx.Provider, { value: context(localState) }, createElement(SurfaceChildrenContext.Provider, { value: [node] }, createElement(RepeatRenderer, { node })));
    const view = render(draw());
    const alpha = () => [...view.container.querySelectorAll('.sh-repeat-section-card')[0].querySelectorAll('.sh-repeat-row')].map(row => row.getAttribute('data-row-key')?.replace(/^s:/, ''));
    expect(alpha()).toEqual(['row-0', 'row-12', 'row-15', 'row-18', 'row-21', 'row-24', 'row-27', 'row-3', 'row-6', 'row-9']);
    expect(view.getByRole('combobox', { name: 'Sort' })).toHaveProperty('value', 'first');
    expect(view.queryByRole('button', { name: 'Reset' })).toBeNull();
    view.rerender(draw({ 'w08-search': 'Item 1' }));
    expect(alpha().slice(0, 5)).toEqual(['row-0', 'row-12', 'row-15', 'row-18', 'row-9']);
    expect([...view.container.querySelectorAll('.sh-repeat-section-card')][0].textContent).toContain('Item 13');
    expect(view.getByText('Alpha (5)')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(view.getByRole('button', { name: 'Alpha only' })).toBeTruthy();
    view.rerender(draw({ 'w08-search': 'zzzz' }));
    expect(view.getByRole('button', { name: 'Reset' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Alpha only' })).toBeNull();
    expect(view.queryByRole('combobox', { name: 'Sort' })).toBeNull();
    expect(view.getByText('No matches')).toBeTruthy();
    view.unmount();
  });
  it('renders grouped rows inside one continuous card and counts beside section titles', () => {
    cleanup();
    const node = fixtureList(), siblings = [node], context: RenderContext = { mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => undefined, local: () => undefined, run: () => {}, store: createSelectionStore(), previous: new Map() };
    const data = [{ id: '1', title: 'One', group: 'Alpha' }, { id: '2', title: 'Two', group: 'Alpha' }, { id: '3', title: 'Three', group: 'Beta' }];
    node.props = { ...node.props, where: undefined, order: undefined, sort: undefined };
    const view = render(createElement(RenderCtx.Provider, { value: context }, createElement(SurfaceChildrenContext.Provider, { value: siblings }, createElement(RepeatCollection, { node, answer: { state: 'ready', records: data } }))));
    expect(view.getByText('Alpha (2)')).toBeTruthy();
    expect(view.getByText('Beta (1)')).toBeTruthy();
    expect([...view.container.querySelectorAll('.sh-repeat-section-card')].map(card => card.querySelectorAll('.sh-repeat-row').length)).toEqual([2, 1]);
    view.unmount();
  });
  it('resets search, filters and sort atomically without losing earlier writes', () => {
    cleanup();
    const fields = { search: { id: 'search', type: 'string', initial: '', maxLength: 64 }, filter: { id: 'filter', type: 'boolean', initial: false }, sort: { id: 'sort', type: 'choice', initial: 'first', options: [{ id: 'first', label: 'Original' }, { id: 'second', label: 'Title' }] } } satisfies Record<string, LocalField>;
    const values = { search: 'Item 1', filter: true, sort: 'second' };
    function Host() {
      const [state, setState] = useState<Record<string, string | boolean>>(values);
      const context: RenderContext = { mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: id => fields[id as keyof typeof fields], local: id => { const value = state[id]; return typeof value === 'boolean' ? { type: 'boolean', value } : typeof value === 'string' ? { type: 'string', value } : undefined; }, run: action => { if (action.type === 'set-local' && (action.value.type === 'string' || action.value.type === 'boolean')) { const value = action.value.value; setState(previous => ({ ...previous, [action.stateId]: value })); } }, store: createSelectionStore(), previous: new Map() };
      const props = { ...base, layout: 'list', search: { stateId: 'search', placeholder: 'Search' }, filters: [{ stateId: 'filter', label: 'Filter' }], sort: { stateId: 'sort', label: 'Sort' } } as RepeatProps;
      return createElement(RenderCtx.Provider, { value: context }, createElement(RepeatControlsBar, { props, noMatch: state.search === 'zzzz' }), createElement('output', null, JSON.stringify(state)));
    }
    const view = render(createElement(Host));
    expect(view.getByRole('combobox', { name: 'Sort' })).toHaveProperty('value', 'second');
    expect(view.container.querySelector('.sh-repeat-sort span')?.textContent).toBe('Sort');
    expect(view.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(view.getByRole('button', { name: 'Filter' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(view.getByRole('textbox', { name: 'Search' }), { target: { value: 'zzzz' } });
    expect(view.queryByRole('combobox', { name: 'Sort' })).toBeNull();
    view.getByRole('button', { name: 'Reset' }).click();
    expect(view.container.querySelector('output')?.textContent).toBe(JSON.stringify({ search: '', filter: false, sort: 'first' }));
    expect(view.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(view.getByRole('button', { name: 'Filter' }).getAttribute('aria-pressed')).toBe('false');
    expect(view.getByRole('combobox', { name: 'Sort' })).toHaveProperty('value', 'first');
    view.unmount();
  });
  it('keeps the pointer refresh action available to non-touch hosts', () => {
    cleanup();
    const context: RenderContext = { mode: 'use', env: { read: () => ({ status: 'unavailable' }) }, house: {}, overlay: { entities: {}, local: {} }, field: () => undefined, local: () => undefined, run: () => {}, store: createSelectionStore(), previous: new Map() };
    let calls = 0;
    const view = render(createElement(RenderCtx.Provider, { value: context }, createElement(RepeatControlsBar, { props: { ...base, layout: 'list', pullToRefresh: true } as RepeatProps, refresh: () => { calls++; } })));
    const refresh = view.getByRole('button', { name: 'Refresh' });
    expect(refresh.hasAttribute('data-refresh')).toBe(true);
    refresh.click();
    expect(calls).toBe(1);
    view.unmount();
  });
});
