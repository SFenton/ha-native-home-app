import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { project, unproject, inRegion, clampPan, zoomAt, commitRect, moveRect, resizeRect, nudge, type Transform } from '../src/shared/composition/picture-surface-geometry';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';
import { compositionAssetManifestHash } from '../server/composition';

const root = path.resolve(import.meta.dirname, '../contract/corpus'), indexPath = path.join(root, 'index.json');
const index = JSON.parse(readFileSync(indexPath, 'utf8')), shipped = shippedCapabilities(root);
const base = createCompositionDocument('picture-surface');
base.localState = [{ id: 'zones', type: 'list', item: { kind: 'object', fields: { rect: { shape: { kind: 'array', of: { kind: 'number' } } }, frameId: { shape: { kind: 'string' } } } }, maxItems: 1, initial: [] }];
const props: any = { size: { type: 'height', points: 300 }, label: { type: 'literal', value: 'Map' }, contentAspect: { type: 'literal', value: 2 }, layers: [], selection: { mode: 'single', stateId: 'zones' }, loadingText: 'Loading', unavailableText: 'Unavailable' };
const node = (p = props): any => ({ id: 'surface', title: 'Map', type: 'picture-surface', layout: { span: 1 }, props: p });
const cases: any[] = [];
const add = (name: string, note: string, document: any, issue?: { code: string; pointer: string }) => {
  let capabilities: string[] = [];
  try { capabilities = compileCompositionDocument(document).capabilities; } catch { capabilities = ['sh.picture-surface@1']; }
  const placed = placeCase(name, note, issue ? 'reject' : 'accept', shippedIssue(shipped, capabilities), issue);
  const envelope = { envelopeVersion: '2.0', publisherId: 'publisher-corpus', revision: 1, updatedAt: '2026-11-14T10:00:00Z', publishedAt: '2026-11-14T10:00:01Z', capabilities, assetManifestSha256: compositionAssetManifestHash(document.assets), document };
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(envelope)}\n`);
  cases.push(placed.entry);
};
for (const [name, p] of [['picture-surface-basic', props], ['surface-orientation-quarter', { ...props, orientation: { rotationDegrees: 90, flipHorizontal: true, flipVertical: false } }], ['surface-controls-view', { ...props, panZoom: { minScale: 1, maxScale: 10 }, controls: [{ corner: 'top-trailing', axis: 'column', buttons: [{ id: 'reset', label: 'Reset', icon: { type: 'sf-symbol', name: 'arrow.counterclockwise', rendering: 'canonical', unavailable: 'fallback' }, action: { type: 'surface', command: 'reset-view' } }] }] }]]) { const doc = structuredClone(base); doc.pages[0].components = [node(p)]; add(name as string, 'Generic picture surface contract.', doc); }
for (const [name, p, code, pointer] of [['picture-surface-no-content', { ...props, contentAspect: undefined }, 'missing_required', '/props/contentAspect'], ['surface-orientation-invalid', { ...props, orientation: { rotationDegrees: 45, flipHorizontal: false, flipVertical: false } }, 'unknown_variant', '/props/orientation/rotationDegrees'], ['surface-controls-no-pan', { ...props, controls: [{ corner: 'top-trailing', axis: 'column', buttons: [{ id: 'reset', label: 'Reset', icon: { type: 'sf-symbol', name: 'arrow.counterclockwise', rendering: 'canonical', unavailable: 'fallback' }, action: { type: 'surface', command: 'reset-view' } }] }] }, 'invalid_combination', '/props/controls/0/buttons/0/action/command']]) { const doc = structuredClone(base); doc.pages[0].components = [node(p)]; add(name as string, 'Invalid generic picture surface contract.', doc, { code: code as string, pointer: `/document/pages/0/components/0${pointer}` }); }
const local = (as: string) => ({ type: 'read', from: { type: 'local-state', stateId: 'zones' }, as, missing: 'unavailable' });
for (const [name, as] of [['local-state-list-read', 'list'], ['local-state-list-scalar', 'string']]) { const doc = structuredClone(base); doc.pages[0].components = as === 'list' ? [node({ ...props, layers: [{ id: 'regions', kind: 'regions', items: local(as), style: {} }] })] : [{ id: 'text', title: 'Text', type: 'text', layout: { span: 1 }, props: { value: { type: 'expr', value: local(as) }, style: 'body', unavailableText: 'Unavailable' } } as any]; add(name, 'List local state read.', doc, as === 'string' ? { code: 'binding_type', pointer: '/document/pages/0/components/0/props/value/value/as' } : undefined); }
const t: Transform = { width: 400, height: 200, aspect: 2, scale: 2.5, pan: [10, -5] };
const vectors: any[] = [];
for (const r of [0, 90, 180, 270] as const) for (const h of [false, true]) for (const v of [false, true]) { const transform = { ...t, orientation: { rotationDegrees: r, flipHorizontal: h, flipVertical: v } }; const point = [.2, .3] as [number, number], p = project(point, transform); vectors.push({ operation: 'project', transform, point, expected: p }); vectors.push({ operation: 'unproject', transform, point: p, expected: unproject(p, transform) }); }
for (const [operation, expected] of [['hit', inRegion([.2, .2], [[[0, 0], [1, 0], [1, 1], [0, 1]]])], ['commit', commitRect([.1, .1, .3, .3])], ['move', moveRect([.1, .1, .3, .3], [.1, .1])], ['resize', resizeRect([.1, .1, .3, .3], 2, [.4, .4])], ['nudge', nudge([.1, .1, .3, .3], [1, 0], t)], ['clampPan', clampPan([1000, 1000], t)], ['zoomAt', zoomAt(t, 3, [200, 100], 1, 10)]]) vectors.push({ operation, expected });
writeFileSync(path.join(root, 'picture-surface-vectors.json'), `${JSON.stringify({ version: 1, vectors }, null, 2)}\n`);
for (const entry of index.cases.filter((item: any) => /^(?:accept|reject)\/(?:pending-)?(?:picture-surface|surface-orientation|surface-controls|local-state-list)-/.test(item.file))) if (!cases.some(item => item.file === entry.file) && existsSync(path.join(root, entry.file))) unlinkSync(path.join(root, entry.file));
index.cases = index.cases.filter((item: any) => existsSync(path.join(root, item.file)) && !/^(?:accept|reject)\/(?:pending-)?(?:picture-surface|surface-orientation|surface-controls|local-state-list)-/.test(item.file));
index.cases.push(...cases);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
