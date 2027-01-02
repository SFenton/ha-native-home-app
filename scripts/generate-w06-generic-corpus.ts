import { readFileSync, writeFileSync } from 'node:fs';
import { migrateW12Corpus } from './corpus-lights-source';
import path from 'node:path';
import { compositionAssetManifestHash } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { stylePreset, stylePresets } from '../src/shared/composition/state-style-presets';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import camera from '../tests/fixtures/camera-composition.json';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const literal = (value: string) => ({ type: 'literal' as const, value });
const icon = { type: 'sf-symbol' as const, name: 'circle', rendering: 'canonical' as const, unavailable: 'fallback' as const };
const source = { id: 'entity', kind: 'ha-entity' as const, entityId: literal('switch.example') };
const asset = { id: 'picture', role: 'content-image' as const, source: { type: 'publisher' as const, path: `/api/assets/${'1'.repeat(64)}.png` }, sha256: '1'.repeat(64), mimeType: 'image/png' as const, byteLength: 1, pixelWidth: 1, pixelHeight: 1 };
const tile = (extra: object = {}): CompositionNode => ({ id: 'tile', type: 'state-tile', title: 'Tile', layout: { span: 1 }, icon, binding: { entityId: 'switch.example', styleId: 'switch-plain' }, props: {}, ...extra });
const alert = (extra: object = {}): CompositionNode => ({ id: 'alert', type: 'inline-alert', title: 'Alert', layout: { span: 1 }, props: { severity: 'info', message: literal('A message') }, ...extra });
const document = (nodes: CompositionNode[], assets = false): CompositionDocument => {
  const base = createCompositionDocument('w06');
  return { ...base, pages: [{ ...base.pages[0], components: nodes }], dataSources: [source], stateStyles: { type: 'state-styles@1', styles: [structuredClone(stylePreset('switch-plain')!)] }, assets: assets ? [asset] : [] };
};
const names = ['inline-alert-info', 'inline-alert-climate-away', 'inline-alert-action', 'inline-alert-domain', 'inline-alert-conditional-domain', 'inline-alert-action-label', 'inline-alert-label-only', 'inline-alert-nested-tap', 'tile-artwork-asset', 'tile-artwork-entity-picture', 'tile-artwork-missing-asset', 'tile-artwork-missing-source', 'tile-artwork-source-kind', 'tile-artwork-backdrop', 'tile-artwork-projected', 'navigation-selected', 'navigation-family', 'deleted-action-tile', 'deleted-style-base', 'deleted-style-built-in', 'deleted-climate-notice', 'style-presets'];
const action = { type: 'push', pageId: 'page-home', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' };
const domain = { type: 'domain', sourceId: 'missing', intent: 'power.toggle', feedback: 'policy', confirmation: { type: 'policy' } };
const artwork = (value: object) => tile({ props: { artwork: value } });
const cases: { name: string; nodes: CompositionNode[]; assets?: boolean; tweak?: (doc: CompositionDocument) => void; issue?: { code: string; pointer: string } }[] = [
  { name: 'inline-alert-info', nodes: [alert()] },
  { name: 'inline-alert-climate-away', nodes: [alert({ props: { severity: 'warning', title: literal('Away'), message: literal('Away Mode Active.') }, visibleWhen: { type: 'state', sourceId: 'entity', path: ['state'], in: ['on'] }, whenUnknown: 'hide' })] },
  { name: 'inline-alert-action', nodes: [alert({ action, props: { severity: 'error', message: literal('A message'), actionLabel: 'Open' } })] },
  { name: 'inline-alert-domain', nodes: [alert({ action: domain, props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })], issue: { code: 'invalid_combination', pointer: '/document/pages/0/components/0/action/type' } },
  { name: 'inline-alert-conditional-domain', nodes: [alert({ action: { type: 'conditional', cases: [{ when: { type: 'exists', value: literal('yes') }, then: domain }], otherwise: { type: 'none' } }, props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })], issue: { code: 'invalid_combination', pointer: '/document/pages/0/components/0/action/cases/0/then/type' } },
  { name: 'inline-alert-action-label', nodes: [alert({ action })], issue: { code: 'missing_required', pointer: '/document/pages/0/components/0/props/actionLabel' } },
  { name: 'inline-alert-label-only', nodes: [alert({ props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })], issue: { code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/actionLabel' } },
  { name: 'inline-alert-nested-tap', nodes: [{ id: 'stack', type: 'stack', title: 'Stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, action, a11y: { element: 'group', label: literal('Stack') }, children: [alert({ action, props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })] }], issue: { code: 'invalid_combination', pointer: '/document/pages/0/components/0/children/0/type' } },
  { name: 'tile-artwork-asset', nodes: [artwork({ type: 'asset', assetId: 'picture' })], assets: true },
  { name: 'tile-artwork-entity-picture', nodes: [artwork({ type: 'entity-picture', sourceId: 'entity' })] },
  { name: 'tile-artwork-missing-asset', nodes: [artwork({ type: 'asset', assetId: 'missing' })], issue: { code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/artwork/assetId' } },
  { name: 'tile-artwork-missing-source', nodes: [artwork({ type: 'entity-picture', sourceId: 'missing' })], issue: { code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/artwork/sourceId' } },
  { name: 'tile-artwork-source-kind', nodes: [artwork({ type: 'entity-picture', sourceId: 'model' })], tweak: doc => { doc.dataSources.push({ id: 'model', kind: 'model', model: 'pipeline@1', inputs: { title: 'Model', parameters: [], request: { type: 'none', value: literal('x') }, steps: [], output: { kind: 'scalar' }, schema: { kind: 'string' } } }); }, issue: { code: 'binding_type', pointer: '/document/pages/0/components/0/props/artwork/sourceId' } },
  { name: 'tile-artwork-backdrop', nodes: [artwork({ type: 'asset', assetId: 'picture' })], assets: true, tweak: doc => { doc.assets[0] = { ...asset, role: 'backdrop' }; }, issue: { code: 'invalid_combination', pointer: '/document/pages/0/components/0/props/artwork/assetId' } },
  { name: 'tile-artwork-projected', nodes: [artwork({ type: 'entity-picture', sourceId: 'entity' })], tweak: doc => { const tile = doc.pages[0].components[0] as Extract<CompositionNode, { type: 'state-tile' }>; tile.binding = { sourceId: 'entity', projection: 'tile-face@1' }; }, issue: { code: 'unknown_field', pointer: '/document/pages/0/components/0/props/artwork' } },
  { name: 'navigation-selected', nodes: [{ id: 'nav', type: 'navigation-tile', title: 'Nav', layout: { span: 1 }, icon, props: { selected: 'navigation-path', subtitle: literal('Subtitle') }, action }] },
  { name: 'navigation-family', nodes: [{ id: 'nav', type: 'navigation-tile', title: 'Nav', layout: { span: 1 }, icon, props: { selected: 'none', subtitle: literal('Subtitle'), family: 'neutral' } as never, action }], issue: { code: 'unknown_field', pointer: '/document/pages/0/components/0/props/family' } },
  { name: 'deleted-action-tile', nodes: [{ id: 'old', type: 'action-tile', title: 'Old', layout: {}, props: {} } as never], issue: { code: 'unknown_variant', pointer: '/document/pages/0/components/0/type' } },
  { name: 'deleted-style-base', nodes: [tile()], tweak: doc => { Object.assign(doc.stateStyles!.styles[0], { base: 'switch' }); }, issue: { code: 'unknown_field', pointer: '/document/stateStyles/styles/0/base' } },
  { name: 'deleted-style-built-in', nodes: [tile()], tweak: doc => { const tile = doc.pages[0].components[0] as Extract<CompositionNode, { type: 'state-tile' }>; Object.assign(tile.binding, { builtIn: 'switch' }); }, issue: { code: 'unknown_field', pointer: '/document/pages/0/components/0/binding/builtIn' } },
  { name: 'deleted-climate-notice', nodes: [{ id: 'old', type: 'climate-control', title: 'Old', layout: {}, props: { kind: 'notice' } } as never], issue: { code: 'unknown_variant', pointer: '/document/pages/0/components/0/props/kind' } },
  { name: 'style-presets', nodes: [tile()], tweak: doc => { doc.stateStyles = { type: 'state-styles@1', styles: structuredClone(stylePresets) }; } },
];
index.cases = index.cases.filter((item: { file: string }) => !names.some(name => item.file === `accept/${name}.json` || item.file === `reject/${name}.json`));
for (const item of cases) {
  const doc = document(item.nodes, item.assets);
  migrateW12Corpus(doc);
  item.tweak?.(doc);
  let issue: { code: string; pointer: string } | undefined;
  let capabilities: string[] = [];
  try { capabilities = compileCompositionDocument(doc).capabilities; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    issue = error.issues[0];
  }
  if (JSON.stringify(issue) !== JSON.stringify(item.issue)) throw new Error(`${item.name}: ${JSON.stringify(issue)} !== ${JSON.stringify(item.issue)}`);
  if (item.issue) {
    const fixed = document(item.nodes, item.assets);
    if (item.name === 'deleted-style-base' || item.name === 'deleted-style-built-in') fixed.pages[0].components = [tile()];
    if (item.name === 'inline-alert-domain' || item.name === 'inline-alert-conditional-domain') fixed.pages[0].components = [alert()];
    if (item.name === 'inline-alert-action-label') fixed.pages[0].components = [alert({ action, props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })];
    if (item.name === 'inline-alert-label-only') fixed.pages[0].components = [alert()];
    if (item.name === 'inline-alert-nested-tap') fixed.pages[0].components = [alert({ action, props: { severity: 'info', message: literal('A message'), actionLabel: 'Open' } })];
    if (item.name.startsWith('tile-artwork')) fixed.pages[0].components = [artwork({ type: 'entity-picture', sourceId: 'entity' })];
    if (item.name === 'tile-artwork-backdrop') fixed.assets = [];
    if (item.name === 'navigation-family') fixed.pages[0].components = [{ id: 'nav', type: 'navigation-tile', title: 'Nav', layout: {}, icon, props: { selected: 'none', subtitle: literal('Subtitle') }, action }];
    if (item.name === 'deleted-action-tile' || item.name === 'deleted-climate-notice') fixed.pages[0].components = [tile()];
    capabilities = compileCompositionDocument(fixed).capabilities;
  }
  const envelope = { envelopeVersion: '2.0', publisherId: 'publisher-demo', revision: 1, updatedAt: '2026-11-13T16:00:00Z', publishedAt: '2026-11-13T16:01:00Z', capabilities, assetManifestSha256: compositionAssetManifestHash(doc.assets), document: doc };
  const file = `${issue ? 'reject' : 'accept'}/${item.name}.json`;
  writeFileSync(path.join(root, file), JSON.stringify(envelope, null, 2) + '\n');
  index.cases.push({ file, outcome: issue ? 'reject' : 'accept', note: `W06 generic ${item.name.replaceAll('-', ' ')}.`, ...(issue ? { issue } : {}) });
}
writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');

const cameraFile = path.join(root, 'accept/camera-tile-face.json');
const cameraEnvelope = JSON.parse(readFileSync(cameraFile, 'utf8'));
const cameraBase = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const cameraDocument = structuredClone(cameraBase.document) as CompositionDocument;
cameraDocument.dataSources.push(camera.source as CompositionDocument['dataSources'][number]);
cameraDocument.pages[0].components.push(camera.tile as CompositionNode);
cameraDocument.modals[0].components = [camera.viewer as CompositionNode];
cameraDocument.modals[0].presentation = { ...cameraDocument.modals[0].presentation, width: 'page', appearance: 'dark' };
cameraEnvelope.document = cameraDocument;
cameraEnvelope.capabilities = compileCompositionDocument(cameraDocument).capabilities;
cameraEnvelope.assetManifestSha256 = compositionAssetManifestHash(cameraDocument.assets);
writeFileSync(cameraFile, JSON.stringify(cameraEnvelope, null, 2) + '\n');
