import type { CompositionDocument } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../flow-records';
import { houseFrom } from '../projections';
import homeDomains from './home-domains.json';
import { lit, node, pageOf, repeat, text } from './wgflow-story';

const record = (id: string, title: string) => ({ id, title });
const sheet = (id: string, title: string, components: unknown[], adaptive = false) => ({
  id, title, icon: { type: 'sf-symbol', name: 'square', rendering: 'canonical', unavailable: 'fallback' }, toolbar: { type: 'replace', groups: [] },
  parameters: { recordId: { type: 'string', default: id === 'w04-detail' ? 'default' : 'x' } },
  layout: { type: 'column', padding: { top: { type: 'token', name: 'm' }, leading: { type: 'token', name: 'l' }, bottom: { type: 'token', name: 'm' }, trailing: { type: 'token', name: 'l' } }, spacing: { type: 'token', name: 'm' }, maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' },
  presentation: { type: 'sheet', width: 'form', adaptive, height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'all-depths', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } }, components,
});
export function w04Story(): { document: CompositionDocument; house: ReturnType<typeof houseFrom> } {
  const document = structuredClone(homeDomains.document) as unknown as CompositionDocument & Record<string, unknown>;
  const shown = text('w04-shown', { type: 'present-arg', name: 'recordId' });
  const action = (id: string, title: string, modalId: string, value: string) => node(id, 'primary-button', { title, props: {}, action: { type: 'present', modalId, arguments: { recordId: lit(value) }, ifPresented: 'replace' } });
  document.navigation = { ...document.navigation, tabs: [], initialPageId: 'w04-home', initialTabId: null };
  document.pages = [pageOf('w04-home', 'Records', [
    action('w04-open', 'Open A', 'w04-a', 'A'), action('w04-open-b', 'Open B', 'w04-a', 'B'),
    repeat('w04-records', 'w04-flow', { axis: 'vertical', limit: 200, loadMore: { trigger: 'button' } }, [node('w04-cell', 'stack', { props: { axis: 'vertical' }, children: [text('w04-cell-title', { type: 'item', path: ['title'] })] })]),
  ])] as CompositionDocument['pages'];
  document.modals = [sheet('w04-a', 'Record A', [shown, action('w04-push', 'Push detail', 'w04-detail', 'default')]), sheet('w04-detail', 'Record detail', [text('w04-detail-value', { type: 'present-arg', name: 'recordId' })], true)] as CompositionDocument['modals'];
  document.dataSources = [{ id: 'w04-flow', kind: 'model', model: 'pipeline@1', inputs: {
    title: 'Records', parameters: [], request: { type: 'service-response', domain: 'demo', service: 'records', timeoutSeconds: 10, responseShape: { kind: 'array', of: { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } } } } }, paging: { cursorField: 'cursor', nextCursor: ['next'], identity: ['id'] } }, steps: [], output: { kind: 'records', max: 100 }, refresh: { on: ['open'], staleAfterSeconds: 300 },
    schema: { kind: 'array', of: { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } } } } },
  } }] as CompositionDocument['dataSources'];
  return { document, house: houseFrom({ states: [] }) };
}
export function w04Records(_sourceId: string, _inputs: unknown): RecordsAnswer {
  return { state: 'ready', records: [record('1', 'Alpha'), record('2', 'Beta')] as Json[], next: 'ready', loadMore: () => { const host = document.querySelector('[data-testid="preview2-host"]'); host?.setAttribute('data-w04-loaded', 'yes'); } };
}
