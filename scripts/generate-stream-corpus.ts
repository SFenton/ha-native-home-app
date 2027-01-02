import { readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { cameraTile } from '../src/shared/composition/templates/camera-tile';
import { cameraViewer } from '../src/shared/composition/templates/camera-viewer';
import { compositionAssetManifestHash } from '../server/composition';
import { placeCase } from './corpus-handshake';

type J = Record<string, any>;
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8'));
const caps = JSON.parse(readFileSync(path.join(root, 'capabilities.json'), 'utf8')) as string[];
const literal = (value: unknown) => ({ type: 'literal', value });
const stream = (inputs: J = {}) => ({ id: 'stream', kind: 'model', model: 'stream@1', inputs: { entityId: literal('camera.example_feed'), transports: [{ type: 'hls' }, { type: 'mjpeg' }], ...inputs } });
const node = (id: string, type: string, props: J = {}, extra: J = {}) => ({ id, title: id, type, layout: { span: 1 }, props, ...extra });
const video = () => node('video', 'video', { sourceId: 'stream' });
const button = (surface = 'row') => node('button', 'bound-control', { kind: 'button', surface, unavailableText: 'Unavailable', subtitle: literal('Snapshot') }, { action: { type: 'player', sourceId: 'stream', command: 'save-frame' } });
const cases: { name: string; source?: J; nodes?: J[]; library?: J[]; tweak?: (doc: J) => void; issue?: J }[] = [
  { name: 'stream-basic', source: stream(), nodes: [video()] },
  { name: 'stream-transports', source: stream({ transports: [{ type: 'webrtc', signalling: 'go2rtc', path: '/api/webrtc/ws', stream: 'feed' }, { type: 'webrtc', signalling: 'whep', url: 'https://example.com/whep' }, { type: 'rtsp', url: 'rtsp://example.com/feed', gateway: { path: '/api/webrtc/ws' } }, { type: 'hls', url: 'https://example.com/feed.m3u8' }] }) },
  { name: 'stream-empty', source: stream({ entityId: undefined, transports: [] }), issue: { code: 'missing_required', pointer: '/document/dataSources/0/inputs/transports' } },
  ...['https:example.com', 'https://example.com?', 'https://@example.com', 'https://example.com#', 'https://example.com\\path', 'https://bad host'].map((url, i) => ({ name: `stream-url-${i}`, source: stream({ transports: [{ type: 'hls', url }] }), issue: { code: 'invalid_value', pointer: '/document/dataSources/0/inputs/transports/0/url' } })),
  { name: 'stream-command', source: stream({ transports: [{ type: 'mjpeg', path: '/api/services/camera' }] }), issue: { code: 'invalid_value', pointer: '/document/dataSources/0/inputs/transports/0/path' } },
  { name: 'stream-duplicate', source: stream({ transports: [{ type: 'hls' }, { type: 'hls' }] }), issue: { code: 'invalid_combination', pointer: '/document/dataSources/0/inputs/transports/1' } },
  { name: 'video', source: stream(), nodes: [video()] },
  { name: 'video-bad-source', nodes: [video()], issue: { code: 'invalid_reference', pointer: '/document/pages/0/components/0/props/sourceId' } },
  { name: 'player', source: stream(), nodes: [button('tile')] },
  { name: 'player-bad-source', nodes: [button('tile')], issue: { code: 'invalid_reference', pointer: '/document/pages/0/components/0/action/sourceId' } },
  { name: 'overlay', source: stream(), nodes: [node('overlay', 'overlay', { anchors: [{ childId: 'on', anchor: 'bottom-leading', inset: { type: 'token', name: 'm' }, width: 'fill' }] }, { children: [video(), node('on', 'stack', { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, { children: [] })] })] },
  { name: 'overlay-component', library: [{ id: 'component', name: 'Component', node: node('overlay', 'overlay', { anchors: [{ childId: 'on', anchor: 'bottom-leading', inset: { type: 'token', name: 'm' }, width: 'fill' }] }, { children: [node('base', 'text', { value: literal('base'), style: 'body', unavailableText: 'Unavailable' }), node('on', 'symbol', { name: { type: 'sf-symbol', name: 'video', rendering: 'canonical', unavailable: 'fallback' }, size: { points: 20 }, rendering: 'monochrome' }, { a11y: { element: 'hidden' } })] }) }], nodes: [{ id: 'ref', type: 'component-ref', componentId: 'component', layout: { span: 1 } }] },
  { name: 'stack-single-pane', nodes: [node('stack', 'stack', { axis: 'horizontal', spacing: { type: 'token', name: 'm' }, collapse: { to: 'vertical', when: ['accessibility-size', 'single-pane', 'overflow'] }, groups: [{ children: ['one'], grow: true }, { children: ['two'], grow: true }] }, { children: [node('one', 'text', { value: literal('A'), style: 'body', unavailableText: 'Unavailable' }), node('two', 'text', { value: literal('B'), style: 'body', unavailableText: 'Unavailable' })] })] },
  { name: 'bound-control-tile', source: stream(), nodes: [button('tile')] },
  { name: 'tile-artwork-http', nodes: [node('art', 'state-tile', { artwork: { type: 'http-request', requestId: 'art', params: {}, refreshSeconds: 30 } }, { icon: { type: 'sf-symbol', name: 'circle', rendering: 'canonical', unavailable: 'fallback' }, binding: { entityId: 'switch.example', styleId: 'switch-plain' } })] },
  { name: 'tile-artwork-operand', nodes: [node('art', 'state-tile', { artwork: { type: 'entity-picture', entity: literal('media_player.example'), refreshSeconds: 30 } }, { icon: { type: 'sf-symbol', name: 'circle', rendering: 'canonical', unavailable: 'fallback' }, binding: { entityId: 'switch.example', styleId: 'switch-plain' } })] },
  { name: 'component-stream-owned', library: [cameraTile.entry], nodes: [{ id: 'ref', type: 'component-ref', componentId: 'camera-tile', layout: { span: 1 }, args: { camera: 'camera.example_feed', name: 'Camera' } }] },
  { name: 'component-stream-owned-invalid', library: [{ ...cameraTile.entry, sources: [stream({ entityId: undefined, transports: [] })] }], nodes: [{ id: 'ref', type: 'component-ref', componentId: 'camera-tile', layout: { span: 1 }, args: { camera: 'camera.example_feed', name: 'Camera' } }], issue: { code: 'missing_required', pointer: '/document/componentLibrary/0/sources/0/inputs/transports' } },
];
const own = (file: string) => /\/(?:stream-|video(?:-bad-source\.json|\.json)|player(?:-bad-source)?\.json|overlay(?:\.json|-component\.json)|stack-single-pane|bound-control-tile|tile-artwork-http|tile-artwork-operand|component-stream-owned)/.test(file);
index.cases = index.cases.filter((entry: J) => !own(entry.file));
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) if (own(`${folder}/${name}`)) unlinkSync(path.join(root, folder, name));
for (const item of cases) {
  const doc = createCompositionDocument('w10');
  doc.pages[0].components = item.nodes as any ?? [];
  doc.dataSources = item.source ? [item.source as any] : [];
  if (doc.dataSources[0]?.kind === 'model' && doc.dataSources[0].model === 'stream@1' && (doc.dataSources[0] as any).inputs.entityId === undefined) delete (doc.dataSources[0] as any).inputs.entityId;
  if (item.library) doc.componentLibrary = item.library as any;
  if (item.name === 'component-stream-owned') { doc.componentLibrary![0] = { ...doc.componentLibrary![0], params: [{ name: 'camera', kind: 'entity-id' }], bindings: [{ param: 'camera', sourceId: 'stream', field: 'inputs/entityId/value' }], node: { ...doc.componentLibrary![0].node, action: { type: 'back' } } } as any; (doc.pages[0].components[0] as any).args = { camera: 'camera.example_feed' }; }
  if (item.name === 'component-stream-owned-invalid' && doc.componentLibrary?.[0]?.sources?.[0]?.kind === 'model') delete (doc.componentLibrary[0].sources[0] as any).inputs.entityId;
  if (item.library?.[0]?.id === 'camera-tile') { doc.modals = [{ ...doc.modals[0], id: 'viewer', title: 'Viewer', parameters: {}, toolbar: { type: 'inherit' }, layout: { type: 'column', padding: { top: { type: 'token', name: 'm' }, bottom: { type: 'token', name: 'm' }, leading: { type: 'token', name: 'm' }, trailing: { type: 'token', name: 'm' } }, spacing: { type: 'token', name: 'm' }, maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' }, presentation: { height: { type: 'full' }, width: 'page', appearance: 'dark' }, icon: { type: 'sf-symbol', name: 'video', rendering: 'canonical', unavailable: 'fallback' }, components: [node('modal-text', 'text', { value: literal('Viewer'), style: 'body', unavailableText: 'Viewer' })] }]; }
  if (item.name.startsWith('tile-artwork')) doc.stateStyles = { type: 'state-styles@1', styles: [{ id: 'switch-plain', name: 'Switch', domain: 'switch', rules: [{ states: ['on'], class: 'resting', active: true }], fallback: { class: 'unknown', active: false } }] } as any;
  if (item.name.startsWith('component-stream-owned')) doc.modals = [];
  item.tweak?.(doc);
  let issue: J | undefined, capabilities: string[] = [];
  try { capabilities = compileCompositionDocument(doc).capabilities; } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; issue = error.issues[0]; }
  if (item.issue && (!issue || issue.code !== item.issue.code || issue.pointer !== item.issue.pointer)) console.error(item.name, issue, item.issue);
  if (!item.issue && issue) console.error(item.name, issue);
  if (item.name === 'component-stream-owned') doc.modals = [];
  if (item.name === 'component-stream-owned-invalid' && doc.componentLibrary?.[0]) { (doc.componentLibrary[0] as any).params = [{ name: 'camera', kind: 'entity-id' }]; (doc.componentLibrary[0] as any).bindings = [{ param: 'camera', sourceId: 'stream', field: 'inputs/entityId/value' }]; (doc.componentLibrary[0] as any).sources[0].id = 'stream'; }
  const envelope = { ...base, document: doc, capabilities, assetManifestSha256: compositionAssetManifestHash(doc.assets) };
  const { file, entry } = placeCase(item.name, `Generic W10 ${item.name} contract case.`, item.issue ? 'reject' : 'accept', undefined, issue);
  writeFileSync(path.join(root, file), `${JSON.stringify(envelope)}\n`);
  if (!index.cases.some((old: J) => old.file === entry.file)) index.cases.push(entry);
}
const additions = ['sh.stream@1', 'sh.video@1', 'sh.player-action@1', 'sh.overlay-content@1', 'sh.stack-single-pane@1', 'sh.control-tile-parts@1', 'sh.component-stream-source@1', 'sh.dynamic-artwork@1', 'sh.image-refresh@1'];
const removed = new Set(['sh.camera-stream@1', 'sh.camera-tile@1', 'sh.camera-video@1', 'sh.camera-controls@1', 'sh.camera-viewer@1', 'sh.video-camera-source@1', 'sh.camera-tile-face@1']);
writeFileSync(path.join(root, 'capabilities.json'), `${JSON.stringify([...new Set([...caps.filter(cap => !removed.has(cap)), ...additions])].sort(), null, 2)}\n`);
index.cases = index.cases.filter((entry: J) => !['camera-tile-face', 'video-camera-with-controls'].some(name => entry.file.includes(name)));
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
void cameraViewer;
