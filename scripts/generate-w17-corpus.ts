import { readFileSync, writeFileSync } from 'node:fs';
import { compositionAssetManifestHash } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { createCompositionDocument, compositionSymbol } from '../src/shared/composition/workspace';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { stylePreset } from '../src/shared/composition/state-style-presets';

const root = 'contract/corpus', indexFile = `${root}/index.json`;
const index = JSON.parse(readFileSync(indexFile, 'utf8'));
const literal = (value: string | number | boolean) => ({ type: 'literal' as const, value });
const call = { type: 'call-service' as const, domain: 'switch', service: 'turn_on', target: { entity_id: literal('switch.example') } };
const isOn = { type: 'state' as const, sourceId: 'entity', path: ['state'], in: ['on'] };
const key = (props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CompositionNode => {
  const node = { id: 'key', title: 'Key', type: 'bound-control', layout: { span: 1 }, icon: compositionSymbol('power'), props: { kind: 'button', surface: 'key', unavailableText: 'Unavailable', ...props }, action: call, ...extra };
  return Object.fromEntries(Object.entries(node).filter(([, value]) => value !== undefined)) as CompositionNode;
};
const tile = (path: string): CompositionNode => ({ id: 'tile', title: 'Tile', type: 'state-tile', layout: { span: 1 }, icon: compositionSymbol('circle'), binding: { entityId: 'switch.example', styleId: 'switch-plain' }, props: { artwork: { type: 'static-path', path } } });
const base = (nodes: CompositionNode[]): CompositionDocument => {
  const doc = createCompositionDocument('w17');
  return { ...doc, pages: [{ ...doc.pages[0], components: nodes }], dataSources: [{ id: 'entity', kind: 'ha-entity', entityId: literal('switch.example') }], stateStyles: { type: 'state-styles@1', styles: [structuredClone(stylePreset('switch-plain')!)] } };
};
const names = ['bound-control-key-surface', 'tile-artwork-static-path', 'deleted-remote-control', 'deleted-media-remote-source', 'key-invalid-kind', 'key-missing-icon', 'key-on-row', 'key-button-active', 'key-button-active-icon', 'key-button-active-fill', 'key-local-on-row', 'key-local-missing', 'key-local-wrong', 'key-hold-player', 'key-row-parts', 'key-module-list', 'static-path-dotdot', 'static-path-empty', 'static-path-host', 'static-path-newline', 'static-path-refresh', 'optimistic-revert-low', 'optimistic-revert-high', 'optimistic-revert-fraction'];
const cases: { name: string; nodes: CompositionNode[]; tweak?: (doc: CompositionDocument) => void }[] = [
  { name: 'bound-control-key-surface', nodes: [key({ kind: 'button', holdRepeat: { initialDelayMs: 400, repeatIntervalMs: 150 } }), key({ kind: 'toggle', isOn, key: { size: 'compact', activeIcon: compositionSymbol('pause.fill'), activeLabel: 'Pause' } }, { id: 'toggle', action: undefined, onAction: call, offAction: call }), key({ kind: 'toggle', isOn }, { id: 'local', action: undefined, onAction: { type: 'set-local', stateId: 'show', value: { type: 'boolean', value: true } }, offAction: { type: 'set-local', stateId: 'show', value: { type: 'boolean', value: false } } })], tweak: doc => { doc.localState = [{ id: 'show', type: 'boolean', initial: false }]; } },
  { name: 'tile-artwork-static-path', nodes: [tile('/local/images/apps/example.png')] },
  { name: 'deleted-remote-control', nodes: [{ id: 'old', type: 'remote-control', title: 'Old', layout: {}, props: {} } as never] },
  { name: 'deleted-media-remote-source', nodes: [], tweak: doc => { doc.dataSources.push({ id: 'old', kind: 'model', model: 'media-remote@1', inputs: { providerId: 'entity' } } as never); } },
  { name: 'key-invalid-kind', nodes: [key({ kind: 'slider' })] },
  { name: 'key-missing-icon', nodes: [key({}, { icon: undefined })] },
  { name: 'key-on-row', nodes: [key({ surface: 'row', key: { size: 'compact' } })] },
  { name: 'key-button-active', nodes: [key({ key: { activeLabel: 'Pause' } })] },
  { name: 'key-button-active-icon', nodes: [key({ key: { activeIcon: compositionSymbol('pause.fill') } })] },
  { name: 'key-button-active-fill', nodes: [key({ key: { activeFill: { type: 'solid-rgb', red: 1, green: 2, blue: 3 } } })] },
  { name: 'key-local-on-row', nodes: [key({ surface: 'row' }, { action: { type: 'set-local', stateId: 'show', value: { type: 'boolean', value: true } } })] },
  { name: 'key-local-missing', nodes: [key({}, { action: { type: 'set-local', stateId: 'missing', value: { type: 'boolean', value: true } } })] },
  { name: 'key-local-wrong', nodes: [key({}, { action: { type: 'set-local', stateId: 'show', value: { type: 'number', value: 1 } } })], tweak: doc => { doc.localState = [{ id: 'show', type: 'boolean', initial: false }]; } },
  { name: 'key-hold-player', nodes: [key({ holdRepeat: { initialDelayMs: 400, repeatIntervalMs: 150 } }, { action: { type: 'player', sourceId: 'stream', command: 'mute' } })], tweak: doc => { doc.dataSources.push({ id: 'stream', kind: 'model', model: 'stream@1', inputs: { transports: [{ type: 'hls', url: 'https://example.com/stream' }] } }); } },
  { name: 'key-row-parts', nodes: [key({ subtitle: literal('Text') })] },
  { name: 'key-module-list', nodes: [{ id: 'section', title: 'Section', type: 'section', layout: { span: 1 }, props: { header: 'Section', footer: '', style: 'module-list', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children: [key()] }] },
  ...['../x', '/x', '//host/x', 'x\n'].map((part, at) => ({ name: ['static-path-dotdot', 'static-path-empty', 'static-path-host', 'static-path-newline'][at], nodes: [tile(part === '//host/x' ? part : part === '/x' ? '/local//x' : `/local/${part}`)] })),
  { name: 'static-path-refresh', nodes: [tile('/local/a.png')], tweak: doc => { const node = doc.pages[0].components[0] as Extract<CompositionNode, { type: 'state-tile' }>; Object.assign(node.props.artwork!, { refreshSeconds: 10 }); } },
  ...[99, 300001, 100.5].map((revertMs, at) => ({ name: ['optimistic-revert-low', 'optimistic-revert-high', 'optimistic-revert-fraction'][at], nodes: [key({}, { action: { ...call, optimistic: [{ target: { type: 'ha-entity', sourceId: 'entity', path: ['state'] }, value: literal('on'), revertMs }] } })] })),
];
index.cases = index.cases.filter((item: { file: string }) => !names.some(name => item.file === `accept/${name}.json` || item.file === `reject/${name}.json`));
for (const item of cases) {
  const doc = base(item.nodes); item.tweak?.(doc);
  let issue: { code: string; pointer: string } | undefined;
  let capabilities: string[] = [];
  try { capabilities = compileCompositionDocument(doc).capabilities; } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; issue = error.issues[0]; }
  if (!issue && !['bound-control-key-surface', 'tile-artwork-static-path'].includes(item.name)) throw new Error(`${item.name}: expected refusal`);
  if (issue && ['bound-control-key-surface', 'tile-artwork-static-path'].includes(item.name)) throw new Error(`${item.name}: ${JSON.stringify(issue)}`);
  if (issue) {
    const fixed = base(item.name.startsWith('static') ? [tile('/local/images/example.png')] : [key()]);
    capabilities = compileCompositionDocument(fixed).capabilities;
  }
  const file = `${issue ? 'reject' : 'accept'}/${item.name}.json`;
  writeFileSync(`${root}/${file}`, `${JSON.stringify({ envelopeVersion: '2.0', publisherId: 'publisher-demo', revision: 1, updatedAt: '2026-11-13T16:00:00Z', publishedAt: '2026-11-13T16:01:00Z', capabilities, assetManifestSha256: compositionAssetManifestHash(doc.assets), document: doc }, null, 2)}\n`);
  index.cases.push({ file, outcome: issue ? 'reject' : 'accept', note: `W17 ${item.name.replaceAll('-', ' ')}.`, ...(issue ? { issue } : {}) });
}
writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
