import type { CompositionDocument } from '../../shared/composition/schema';
import type { PipelineInputs } from '../../shared/composition/pipeline';
import type { RecordsAnswer } from '../flow-records';
import { houseFrom } from '../projections';
import { lit, node, pageOf, repeat } from './wgflow-story';
import home from './home-domains.json';
import { useState } from 'react';
import { removeWithUndo } from '../../workspace2/repeat-collection/starters';

export function w08Story(): { document: CompositionDocument; house: ReturnType<typeof houseFrom> } {
  const document = structuredClone(home.document) as unknown as CompositionDocument;
  document.navigation = { ...document.navigation, tabs: [], initialPageId: 'w08-home', initialTabId: null };
  document.localState = [{ id: 'w08-search', type: 'string', initial: '', maxLength: 64 }, { id: 'w08-filter', type: 'boolean', initial: false }, { id: 'w08-sort', type: 'choice', initial: 'first', options: [{ id: 'first', label: 'Original' }, { id: 'second', label: 'Title' }] }];
  const cell = node('w08-cell', 'row', { props: { primary: { type: 'expr', value: { type: 'item', path: ['title'] } }, secondary: { type: 'expr', value: { type: 'item', path: ['group'] } }, value: lit(''), accessory: 'none', loadingText: 'Loading', unavailableText: 'Unavailable' } });
  const list = (id: string, options: Record<string, unknown>) => repeat(id, 'w08-flow', { axis: 'vertical', layout: 'list', key: ['id'], ...options }, [{ ...cell, id: `${id}-cell` }]);
  const search = { type: 'read', from: { type: 'local-state', stateId: 'w08-search' }, as: 'string', missing: 'unavailable' };
  const where = { type: 'any', of: [{ type: 'compare', op: 'eq', left: { type: 'text', op: 'trim', of: search }, right: lit('') }, { type: 'compare', op: 'eq', left: { type: 'text', op: 'contains', of: { type: 'text', op: 'lower', of: { type: 'item', path: ['title'] } }, search: { type: 'text', op: 'lower', of: search } }, right: lit(true) }] };
  const filter = { type: 'read', from: { type: 'local-state', stateId: 'w08-filter' }, as: 'boolean', missing: 'unavailable' };
  const filtered = { type: 'all', of: [where, { type: 'any', of: [{ type: 'compare', op: 'eq', left: filter, right: lit(false) }, { type: 'compare', op: 'eq', left: { type: 'item', path: ['group'] }, right: lit('Alpha') }] }] };
  document.pages = [pageOf('w08-home', 'Collection', [list('w08-list', { list: { style: 'inset-grouped' }, sections: { by: { type: 'item', path: ['group'] }, order: { type: 'first-seen' }, showCount: true }, search: { stateId: 'w08-search', placeholder: 'Search', clearLabel: 'Clear search' }, filters: [{ stateId: 'w08-filter', label: 'Alpha only' }], sort: { stateId: 'w08-sort', label: 'Sort', orders: [{ option: 'first', keys: [{ value: { type: 'item', path: ['id'] }, kind: 'text', direction: 'ascending' }] }, { option: 'second', keys: [{ value: { type: 'item', path: ['title'] }, kind: 'text', direction: 'descending' }] }] }, where: filtered, noMatchText: 'No matches', pullToRefresh: true, loadMore: { trigger: 'near-end', label: 'Load More' } })]), pageOf('w08-grid', 'Grid', [list('w08-grid', { layout: 'grid', grid: { minItemWidth: 160, maxColumns: 4 } })]), pageOf('w08-carousel', 'Carousel', [repeat('w08-strip', 'w08-flow', { axis: 'horizontal', layout: 'horizontal-carousel', key: ['id'], carousel: { sizing: { type: 'width', minItemWidth: 160, maxItemWidth: 240 }, snap: 'page', indicator: 'pill-dots', buttons: 'regular-width' } }, [{ ...cell, id: 'w08-strip-cell' }])])] as CompositionDocument['pages'];
  document.pages.push(pageOf('w08-cards', 'Cards', [list('w08-cards-list', { list: { style: 'cards' } })]) as CompositionDocument['pages'][number]);
  document.pages.push(pageOf('w08-actions', 'Row actions', [list('w08-actions-list', { checkable: removeWithUndo('w08-flow'), swipeActions: { leading: { fullSwipe: true, actions: [{ id: 'mark', label: 'Mark', symbol: { type: 'sf-symbol', name: 'checkmark.circle', rendering: 'canonical', unavailable: 'fallback' }, tone: 'positive', action: { type: 'back' } }] }, trailing: { fullSwipe: true, actions: [{ id: 'remove', label: 'Remove', symbol: { type: 'sf-symbol', name: 'trash', rendering: 'canonical', unavailable: 'fallback' }, tone: 'destructive', action: { type: 'back' } }] } } })]) as CompositionDocument['pages'][number]);
  document.pages.push(pageOf('w08-mixed', 'Mixed', [node('w08-mixed-head', 'text', { props: { value: lit('Collection heading'), style: 'headline', unavailableText: 'Unavailable' } }), list('w08-mixed-list', {}), node('w08-mixed-tail', 'text', { props: { value: lit('Collection footer'), style: 'body', unavailableText: 'Unavailable' } })]) as CompositionDocument['pages'][number]);
  document.modals = []; delete document.levels; delete document.componentLibrary;
  const sheet = structuredClone((home.document as any).modals[0]);
  if (sheet) {
    const homeList = document.pages[0].components[0];
    sheet.id = 'w08-sheet'; sheet.title = 'Collection'; sheet.presentation = { ...sheet.presentation, appearance: 'system' };
    if (homeList.type === 'repeat') sheet.components = [{ ...structuredClone(homeList), id: 'w08-sheet-list', children: homeList.children.map(child => ({ ...child, id: `w08-sheet-list-${child.id}` })) }];
    document.modals = [sheet];
  }
  const shape = { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } }, group: { shape: { kind: 'string' } }, checked: { shape: { kind: 'boolean' }, optional: true } } } as const;
  document.dataSources = [{ id: 'w08-flow', kind: 'model', model: 'pipeline@1', inputs: { title: 'Collection', parameters: [], request: { type: 'service-response', domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'object', fields: { records: { shape: { kind: 'array', of: shape } } } }, paging: { cursorField: 'cursor', nextCursor: ['next'], identity: ['id'], maximumItems: 500 } }, steps: [{ id: 'w08-get', op: 'get', path: ['records'] }], output: { kind: 'records', max: 500 }, schema: { kind: 'array', of: shape }, refresh: { on: ['manual'], staleAfterSeconds: 300 } } }];
  return { document, house: houseFrom({ states: [] }) };
}
export function w08Records(_id: string, _inputs: PipelineInputs): RecordsAnswer {
  const [page, setPage] = useState(1), [loading, setLoading] = useState(false), [refreshing, setRefreshing] = useState(false);
  const rows = Array.from({ length: page === 1 ? 30 : 75 }, (_, index) => ({ id: `row-${index}`, title: `Item ${index + 1}`, group: ['Alpha', 'Beta', 'Gamma'][index % 3] }));
  return { state: 'ready', records: rows, page, sourceCount: rows.length, next: page === 1 ? loading ? 'loading' : 'ready' : undefined, loadMore: () => { if (loading || refreshing) return; setLoading(true); setTimeout(() => { setPage(2); setLoading(false); }, 300); }, refresh: async () => { setRefreshing(true); await new Promise(resolve => setTimeout(resolve, 300)); setPage(1); setRefreshing(false); }, refreshing };
}
