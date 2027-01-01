import type { CompositionDocument } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../flow-records';
import { houseFrom } from '../projections';
import { ApiError } from '../../api';
import { useRecords } from '../../workspace2/data/useRecords';
import type { ServiceRow } from '../../workspace2/pickers/services';
import type { PipelineInputs } from '../../shared/composition/pipeline';
import homeDomains from './home-domains.json';
import { lit, node, pageOf, repeat, text } from './wgflow-story';

const label = (index: number): string => index < 3 ? String.fromCharCode(65 + index) : String(index + 1);
const records = Array.from({ length: 45 }, (_, index) => {
  const name = label(index);
  return { id: `item-${String(index + 1).padStart(2, '0')}`, title: `Demo Item ${name}`, ...(index === 3 ? {} : { category: ['Alpha', 'Beta', 'Gamma'][index % 3] }), entityId: `sensor.demo_item_${name.toLowerCase()}` };
});
const action = (id: string, title: string, value: unknown = lit(id), entity: unknown = lit(`sensor.demo_item_${id.toLowerCase()}`)) =>
  node(id, 'primary-button', { title, props: {}, action: { type: 'present', modalId: 'w04-detail', arguments: { recordId: value, entityId: entity }, ifPresented: 'replace' } });
const sheet = (id: string, title: string, components: unknown[], adaptive = false) => ({
  id, title, icon: { type: 'sf-symbol', name: 'square', rendering: 'canonical', unavailable: 'fallback' }, toolbar: { type: 'replace', groups: [] },
  parameters: { recordId: { type: 'string', label: 'Record ID' }, entityId: { type: 'entity-id', label: 'Entity ID', optional: true } },
  layout: { type: 'column', padding: { top: { type: 'token', name: 'm' }, leading: { type: 'token', name: 'l' }, bottom: { type: 'token', name: 'm' }, trailing: { type: 'token', name: 'l' } }, spacing: { type: 'token', name: 'm' }, maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' },
  presentation: { type: 'sheet', width: 'form', adaptive, height: { type: 'full' }, appearance: 'dark', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'all-depths', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } }, components,
});
const shape = { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } }, category: { shape: { kind: 'string' }, optional: true }, entityId: { shape: { kind: 'string' } } } } as const;
const list = { kind: 'array', of: shape } as const;
const read = (sourceId: string, path: string[]) => ({ type: 'read', from: { type: 'source', sourceId, path }, as: 'string', missing: 'unavailable' });
const short = (value: unknown) => ({ type: 'text', op: 'replace', of: value, search: lit('Demo Item '), with: lit('') });
export function w04Story(): { document: CompositionDocument; house: ReturnType<typeof houseFrom> } {
  const document = structuredClone(homeDomains.document) as unknown as CompositionDocument & Record<string, unknown>;
  document.navigation = { ...document.navigation, tabs: [], initialPageId: 'w04-home', initialTabId: null };
  document.localState = [{ id: 'w04-search', type: 'string', initial: '', maxLength: 64 }];
  document.pages = [pageOf('w04-home', 'Demo Library', [
    text('w04-calendar', { type: 'calendar', op: 'format-pattern', of: lit('2026-11-01T01:30:00-07:00'), pattern: "dddd, MMMM D 'at' h:mm A 'M'" }),
    text('w04-dst', { type: 'calendar', op: 'add-days', of: lit('2026-11-01T01:30:00-07:00'), days: lit(0) }),
    node('w04-search-control', 'local-control', { title: 'Search records', props: { stateId: 'w04-search', kind: 'text-field', placeholder: 'Find a record' } }),
    repeat('w04-records', 'w04-flow', { axis: 'vertical', limit: 200, loadMore: { trigger: 'button', label: 'Load More', loadingLabel: 'Loading…', retryLabel: 'Retry' }, truncatedText: 'The remaining records were truncated.' }, [
      node('w04-cell', 'row', { props: { primary: { type: 'expr', value: { type: 'item', path: ['title'] } }, secondary: { type: 'expr', value: { type: 'item', path: ['category'] } }, value: lit(''), accessory: 'disclosure', loadingText: 'Loading', unavailableText: 'Unavailable' },
        action: { type: 'present', modalId: 'w04-detail', arguments: { recordId: short({ type: 'item', path: ['title'] }), entityId: { type: 'item', path: ['entityId'] } }, ifPresented: 'replace' } }),
    ]),
  ])] as CompositionDocument['pages'];
  document.modals = [sheet('w04-detail', 'Record detail', [
    text('w04-shown', { type: 'format', pattern: 'Frozen argument: {id}', args: { id: { type: 'present-arg', name: 'recordId' } } }),
    text('w04-dynamic', { type: 'format', pattern: 'Scoped entity: {value}', args: { value: read('w04-entity', ['state']) } }),
    text('w04-flow-value', { type: 'format', pattern: 'Scoped flow: {value}', args: { value: read('w04-detail-flow', ['value']) } }),
    action('w04-replace', 'Replace with Record B', lit('B'), lit('sensor.demo_item_b')),
  ], true)] as CompositionDocument['modals'];
  document.levels = undefined;
  document.componentLibrary = undefined;
  document.dataSources = [
    { id: 'w04-flow', kind: 'model', model: 'pipeline@1', inputs: {
      title: 'Demo Library', parameters: [{ name: 'search', type: 'string', value: { type: 'read', from: { type: 'local-state', stateId: 'w04-search' }, as: 'string', missing: 'unavailable' }, debounceMs: 250 }],
      request: { type: 'service-response', domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'object', fields: { records: { shape: list }, next: { shape: { kind: 'string' }, optional: true }, more: { shape: { kind: 'boolean' } } } }, paging: { cursorField: 'cursor', nextCursor: ['next'], hasMore: ['more'], identity: ['id'], maximumItems: 200, maxPages: 4 } },
      steps: [{ id: 'w04-get', op: 'get', path: ['records'] }, { id: 'w04-filter', op: 'filter', where: { type: 'all', of: [{ type: 'compare', op: 'ne', left: { type: 'item', path: ['id'] }, right: lit('') }, { type: 'exists', value: { type: 'item', path: ['title'] } }, { type: 'compare', op: 'eq', left: { type: 'collection', op: 'some', of: { type: 'list', items: [lit('Alpha'), lit('Beta'), lit('Gamma')] }, where: { type: 'compare', op: 'eq', left: { type: 'item', path: [] }, right: lit('Alpha') } }, right: lit(true) }] } }], output: { kind: 'records', max: 200 }, refresh: { on: ['open','interval'], intervalSeconds: 60, staleAfterSeconds: 300 }, schema: list,
    } },
    { id: 'w04-registry', kind: 'model', model: 'pipeline@1', inputs: { title: 'Demo Registry', parameters: [], request: { type: 'entities', selector: { domain: { type: 'literal', value: 'sensor' }, limit: 45 }, attributes: [] }, steps: [], output: { kind: 'records', max: 45 }, schema: { kind: 'array', of: { kind: 'object', fields: { entityId: { shape: { kind: 'string' } }, state: { shape: { kind: 'string' } } } } } } },
    { id: 'w04-entity', kind: 'ha-entity', entityId: { type: 'present-arg', name: 'entityId', path: [] } },
    { id: 'w04-detail-flow', kind: 'model', model: 'pipeline@1', inputs: { title: 'Record detail', parameters: [{ name: 'record', type: 'string', value: { type: 'present-arg', name: 'recordId' } }], request: { type: 'none', value: { type: 'param', name: 'record' } }, steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' } } },
  ] as CompositionDocument['dataSources'];
  return { document, house: houseFrom({ states: records.map((item, index) => ({ entityId: item.entityId, state: `Live ${label(index)}`, name: item.title })) }) };
}

export const w04Records = (sourceId: string, inputs: PipelineInputs): RecordsAnswer => useRecords(sourceId, inputs);
export const w04Services = async (): Promise<ServiceRow[]> => [{ domain: 'demo', service: 'records', name: 'Demo records', fields: {}, target: false, readOnly: true }];
/** The fixture supplies only the service response; production hooks own debounce, cursor, retry and pipeline evaluation. */
export function w04Transport(): <T>(path: string, init?: RequestInit) => Promise<T> {
  let failed = false;
  return async <T,>(path: string, init?: RequestInit): Promise<T> => {
    if (path !== '/native/api/ha/flow-run') throw new Error(`Unexpected W04 service ${path}`);
    const body = JSON.parse(String(init?.body)) as { inputs: PipelineInputs; cursor?: string; localState?: Record<string, Json> };
    const query = typeof body.localState?.['w04-search'] === 'string' ? body.localState['w04-search'] : '';
    const page = body.cursor ? Number(body.cursor.slice('page-'.length)) : 0;
    const filtered = records.filter(item => item.title.toLowerCase().includes(query.toLowerCase()));
    const items = filtered.slice(page * 20, (page + 1) * 20), more = filtered.length > (page + 1) * 20;
    if (page === 1 && !failed && !query) { failed = true; await new Promise(resolve => setTimeout(resolve, 300)); throw new ApiError('Demo page 2 failed; retry to continue.', 503); }
    if (page) await new Promise(resolve => setTimeout(resolve, 200));
    return { source: 'live', at: '2026-11-01T01:30:00-07:00', response: { records: items, next: more ? `page-${page + 1}` : null, more }, output: items } as T;
  };
}
