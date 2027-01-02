import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { createCompositionDocument, createCompositionPage } from '../src/shared/composition/workspace';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8'));
const names = ['shell-profile', 'page-visits', 'push-item', 'navigation-tile-values', 'status-pill-parts', 'tile-ink-rules'];
const literal = (value: string | number) => ({ type: 'literal', value });
const symbol = { type: 'sf-symbol', name: 'house', rendering: 'canonical', unavailable: 'fallback' };
const push = (pageId: unknown) => ({ type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' });
const item = (path: string[]) => ({ type: 'item', path });
const read = (key?: unknown) => ({ type: 'read', from: { type: 'source', sourceId: 'visits', path: ['lastVisitedAt'], ...(key ? { key } : {}) }, as: 'string', missing: 'unavailable' });
const pill = (props = {}) => ({ id: 'pill', title: 'Status', type: 'status-pill', layout: { span: 1 }, icon: symbol, props: { value: literal('Ready'), unavailableText: 'Unavailable', ...props } });
const tile = (fill = '#0D8457') => ({ id: 'tile', title: 'Room', type: 'navigation-tile', layout: { span: 1 }, icon: symbol, props: { selected: 'none', subtitle: literal(''), presentation: { layout: 'standard', titleLines: 1, fill: { type: 'bound-color', value: item(['fill']), fallback: { type: 'solid-rgb', red: 13, green: 132, blue: 87 }, exact: true } } }, action: push(item(['pageId'])) });
const flow = (fill = '#0D8457') => ({ id: 'rooms', kind: 'model', model: 'pipeline@1', inputs: { title: 'Rooms', parameters: [], request: { type: 'none', value: literal([] as never) }, steps: [], output: { kind: 'records', max: 100 }, schema: { kind: 'array', of: { kind: 'object', fields: { pageId: { shape: { kind: 'string' } }, fill: { shape: { kind: 'string' } } } } } } });
const repeat = (child: unknown, fill = '#0D8457') => ({ id: 'repeat', title: 'Rooms', type: 'repeat', layout: { span: 1 }, props: { providerId: 'rooms', axis: 'vertical', spacing: { type: 'token', name: 'm' }, loadingText: 'Loading', emptyText: 'Empty', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Stale' }, children: [child] });
const cases: { name: string; outcome: 'accept' | 'reject'; edit: (doc: any) => void }[] = [
  { name: 'shell-profile', outcome: 'accept', edit: doc => { doc.navigation.chrome.groups[1].items = [{ id: 'header', type: 'shell-header', visibility: 'always', leading: [{ id: 'quickLinks.open', label: 'Quick Links', menuLabel: 'Quick Links', icon: symbol, action: { type: 'present', modalId: 'modal-swatch', arguments: {}, ifPresented: 'reject' } }], trailing: [], profile: { label: 'Profile', menuLabel: 'Your Summary', action: { type: 'present', modalId: 'modal-swatch', arguments: {}, ifPresented: 'reject' }, badge: { type: 'none' } } }]; } },
  { name: 'page-visits', outcome: 'accept', edit: doc => { doc.dataSources.push({ id: 'visits', kind: 'model', model: 'app-state@1', inputs: { topic: 'page-visits' } }); doc.pages[2].components = [{ ...pill(), props: { value: { type: 'expr', value: read(literal('page-lattice')) }, unavailableText: 'Unavailable' } }]; } },
  { name: 'page-visits-missing-key', outcome: 'reject', edit: doc => { doc.dataSources.push({ id: 'visits', kind: 'model', model: 'app-state@1', inputs: { topic: 'page-visits' } }); doc.pages[2].components = [{ ...pill(), props: { value: { type: 'expr', value: read() }, unavailableText: 'Unavailable' } }]; } },
  { name: 'push-item', outcome: 'accept', edit: doc => { const source = flow(); source.inputs.request.value = { type: 'literal', value: [{ pageId: 'page-lattice', fill: '#0D8457' }] } as never; doc.dataSources.push(source); doc.pages[2].components = [repeat(tile())]; } },
  { name: 'navigation-tile-values', outcome: 'accept', edit: doc => { const source = flow(); source.inputs.request.value = { type: 'literal', value: [{ pageId: 'page-lattice', fill: '#0D8457' }] } as never; doc.dataSources.push(source); doc.pages[2].components = [repeat(tile())]; } },
  { name: 'navigation-tile-values-contrast', outcome: 'reject', edit: doc => { const source = flow(); source.inputs.request.value = { type: 'literal', value: [{ pageId: 'page-lattice', fill: '#FFFFFF' }] } as never; doc.dataSources.push(source); doc.pages[2].components = [repeat(tile())]; } },
  { name: 'status-pill-parts', outcome: 'accept', edit: doc => { doc.pages[2].components = [{ id: 'rail', title: 'Status', type: 'status-rail', layout: { span: 1 }, props: {}, children: [pill()] }]; } },
  { name: 'tile-ink-rules', outcome: 'accept', edit: doc => { doc.pages[2].components = [{ id: 'tile', title: 'Tile', type: 'state-tile', layout: { span: 1 }, icon: symbol, binding: { entityId: 'switch.demo_lamp', styleId: 'switch-plain' }, props: {}, glyphTint: { type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: { type: 'solid-rgb', red: 1, green: 2, blue: 3 } }], otherwise: { type: 'solid-rgb', red: 4, green: 5, blue: 6 } } }]; } },
];
for (const entry of cases) {
  const draft = structuredClone(base);
  entry.edit(draft.document);
  let issue;
  try { draft.capabilities = compileCompositionDocument(draft.document).capabilities; } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; issue = error.issues[0]; }
  if (entry.outcome === 'accept' && issue) throw new Error(`${entry.name}: ${JSON.stringify(issue)}`);
  if (entry.outcome === 'reject' && !issue) throw new Error(`${entry.name}: expected rejection`);
  const file = `${entry.outcome}/${entry.name}.json`;
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  index.cases = index.cases.filter((item: { file: string }) => item.file !== file);
  index.cases.push({ file, outcome: entry.outcome, note: `W12 contract case ${entry.name}`, ...(issue ? { issue: { code: issue.code, pointer: issue.pointer } } : {}) });
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
mkdirSync(path.join(root, 'evaluation'), { recursive: true });
for (const [name, key] of [['page-visits-a-b-c', 'a'], ['page-visits-c-a-b', 'c'], ['page-visits-b-c-a', 'b']] as const) writeFileSync(path.join(root, 'evaluation', `${name}.json`), `${JSON.stringify({ format: 1, name, note: 'A keyed visit resolves the current record page.', subject: { operand: { type: 'read', from: { type: 'source', sourceId: 'visits', path: ['lastVisitedAt'], key: { type: 'item', path: ['pageId'] } }, as: 'string', missing: 'unavailable' } }, env: { item: { pageId: key } }, expected: { status: 'unavailable' } }, null, 2)}\n`);
