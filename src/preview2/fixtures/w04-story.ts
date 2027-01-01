import { useContext, useEffect, useRef, useState } from 'react';
import type { CompositionDocument } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../flow-records';
import { RenderCtx } from '../render-context';
import { houseFrom } from '../projections';
import { evaluatePipeline, type PipelineInputs } from '../../shared/composition/pipeline';
import homeDomains from './home-domains.json';
import { lit, node, pageOf, repeat, text } from './wgflow-story';

const letters = (index: number): string => index < 26 ? String.fromCharCode(65 + index) : `A${String.fromCharCode(65 + index - 26)}`;
const records = Array.from({ length: 45 }, (_, index) => {
  const id = letters(index);
  return { id, title: `Record ${id}`, entityId: `sensor.demo_record_${id.toLowerCase()}`, ...(index === 0 ? { description: 'Optional field present on Record A' } : {}) };
});
const action = (id: string, title: string, value: unknown = lit(id), entity: unknown = lit(`sensor.demo_record_${id.toLowerCase()}`)) =>
  node(id, 'primary-button', { title, props: {}, action: { type: 'present', modalId: 'w04-detail', arguments: { recordId: value, entityId: entity }, ifPresented: 'replace' } });
const sheet = (id: string, title: string, components: unknown[]) => ({
  id, title, icon: { type: 'sf-symbol', name: 'square', rendering: 'canonical', unavailable: 'fallback' }, toolbar: { type: 'replace', groups: [] },
  parameters: { recordId: { type: 'string', label: 'Record ID' }, entityId: { type: 'entity-id', label: 'Entity ID', optional: true } },
  layout: { type: 'column', padding: { top: { type: 'token', name: 'm' }, leading: { type: 'token', name: 'l' }, bottom: { type: 'token', name: 'm' }, trailing: { type: 'token', name: 'l' } }, spacing: { type: 'token', name: 'm' }, maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' },
  presentation: { type: 'sheet', width: 'form', adaptive: false, height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'all-depths', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } }, components,
});
const shape = { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } }, entityId: { shape: { kind: 'string' } }, description: { shape: { kind: 'string' }, optional: true } } } as const;
const list = { kind: 'array', of: shape } as const;
const read = (sourceId: string, path: string[]) => ({ type: 'read', from: { type: 'source', sourceId, path }, as: 'string', missing: 'unavailable' });
export function w04Story(): { document: CompositionDocument; house: ReturnType<typeof houseFrom> } {
  const document = structuredClone(homeDomains.document) as unknown as CompositionDocument & Record<string, unknown>;
  document.navigation = { ...document.navigation, tabs: [], initialPageId: 'w04-home', initialTabId: null };
  document.localState = [{ id: 'w04-search', type: 'string', initial: '', maxLength: 64 }];
  document.pages = [pageOf('w04-home', 'Demo Library', [
    text('w04-calendar', { type: 'calendar', op: 'format-pattern', of: lit('2026-11-02T09:30:00'), pattern: "dddd, MMMM D 'at' h:mm A" }),
    node('w04-search-control', 'local-control', { title: 'Search records', props: { stateId: 'w04-search', kind: 'text-field', placeholder: 'Find a record' } }),
    repeat('w04-records', 'w04-flow', { axis: 'vertical', limit: 200, loadMore: { trigger: 'button', label: 'Load More', loadingLabel: 'Loading…', retryLabel: 'Retry' }, truncatedText: 'The remaining records were truncated.' }, [
      node('w04-cell', 'row', { props: { primary: { type: 'expr', value: { type: 'item', path: ['title'] } }, secondary: { type: 'expr', value: { type: 'item', path: ['description'] } }, value: lit(''), accessory: 'disclosure', loadingText: 'Loading', unavailableText: 'Unavailable' },
        action: { type: 'present', modalId: 'w04-detail', arguments: { recordId: { type: 'item', path: ['id'] }, entityId: { type: 'item', path: ['entityId'] } }, ifPresented: 'replace' } }),
    ]),
  ])] as CompositionDocument['pages'];
  document.modals = [sheet('w04-detail', 'Record detail', [
    text('w04-shown', { type: 'format', pattern: 'Frozen argument: {id}', args: { id: { type: 'present-arg', name: 'recordId' } } }),
    text('w04-dynamic', { type: 'format', pattern: 'Scoped entity: {value}', args: { value: read('w04-entity', ['state']) } }),
    text('w04-flow-value', { type: 'format', pattern: 'Scoped flow: {value}', args: { value: read('w04-detail-flow', ['value']) } }),
    action('w04-replace', 'Replace with Record B', lit('B'), lit('sensor.demo_record_b')),
  ])] as CompositionDocument['modals'];
  document.levels = undefined;
  document.componentLibrary = undefined;
  document.dataSources = [
    { id: 'w04-flow', kind: 'model', model: 'pipeline@1', inputs: {
      title: 'Demo Library', parameters: [{ name: 'search', type: 'string', value: { type: 'read', from: { type: 'local-state', stateId: 'w04-search' }, as: 'string', missing: 'unavailable' }, debounceMs: 250 }],
      request: { type: 'service-response', domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'object', fields: { records: { shape: list }, next: { shape: { kind: 'string' }, optional: true } } }, paging: { cursorField: 'cursor', nextCursor: ['next'], hasMore: ['more'], identity: ['id'], maximumItems: 200, maxPages: 4 } },
      steps: [{ id: 'w04-get', op: 'get', path: ['records'] }], output: { kind: 'records', max: 200 }, refresh: { on: ['open'], staleAfterSeconds: 300 }, schema: list,
    } },
    { id: 'w04-entity', kind: 'ha-entity', entityId: { type: 'present-arg', name: 'entityId', path: [] } },
    { id: 'w04-detail-flow', kind: 'model', model: 'pipeline@1', inputs: { title: 'Record detail', parameters: [{ name: 'record', type: 'string', value: { type: 'present-arg', name: 'recordId' } }], request: { type: 'none', value: { type: 'param', name: 'record' } }, steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' } } },
  ] as CompositionDocument['dataSources'];
  return { document, house: houseFrom({ states: records.map(item => ({ entityId: item.entityId, state: `Live ${item.id}`, name: item.title })) }) };
}

type StoryPage = { records: Json[]; next?: 'ready' | 'loading' | 'error'; page: number };
const initial = (): StoryPage => ({ records: [], page: 0 });
const pageRecords = (query: string, page: number) => {
  const filtered = records.filter(item => item.title.toLowerCase().includes(query.toLowerCase()));
  const items = filtered.slice(page * 20, (page + 1) * 20);
  return { items, more: filtered.length > (page + 1) * 20 };
};
export function w04Records(sourceId: string, inputs: PipelineInputs): RecordsAnswer {
  const context = useContext(RenderCtx);
  const query = typeof context?.env.localState?.['w04-search'] === 'string' ? context.env.localState['w04-search'] : '';
  const [state, setState] = useState<StoryPage>(initial);
  const request = useRef({ query: '', failed: false, timer: undefined as ReturnType<typeof setTimeout> | undefined, version: 0 });
  const apply = (query: string, page: number, previous: Json[] = []) => {
    const { items, more } = pageRecords(query, page);
    const result = evaluatePipeline(inputs, { records: items, next: more ? `page-${page + 1}` : null, more }, { clock: { now: '2026-11-02T09:30:00', utcOffsetMinutes: -480, timeZone: 'America/Los_Angeles' } });
    const output = result.status === 'ok' && Array.isArray(result.output) ? result.output : [];
    setState({ records: [...previous, ...output], next: more ? 'ready' : undefined, page: page + 1 });
  };
  useEffect(() => {
    if (sourceId !== 'w04-flow') return;
    const run = request.current, changed = run.query !== query;
    const version = ++run.version; run.query = query;
    if (changed) { clearTimeout(run.timer); run.failed = false; setState(initial()); }
    if (changed) run.timer = setTimeout(() => { if (version === run.version) apply(query, 0); }, 250);
    else apply(query, 0);
    return () => { if (run.timer) clearTimeout(run.timer); };
  }, [sourceId, query]);
  const loadMore = () => {
    const run = request.current, version = run.version, page = state.page;
    if (state.next !== 'ready' && state.next !== 'error') return;
    if (!run.failed && !query) {
      run.failed = true; setState(previous => ({ ...previous, next: 'loading' }));
      run.timer = setTimeout(() => { if (version === run.version) setState(previous => ({ ...previous, next: 'error' })); }, 350);
      return;
    }
    setState(previous => ({ ...previous, next: 'loading' }));
    run.timer = setTimeout(() => { if (version === run.version) apply(query, page, state.records); }, 350);
  };
  return { state: state.page ? state.records.length ? 'ready' : 'empty' : 'loading', records: state.records, next: state.next, loadMore, page: state.page };
}
