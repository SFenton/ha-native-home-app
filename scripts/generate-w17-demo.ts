import { readFileSync, writeFileSync } from 'node:fs';
import { withTemplates, templateRef, mediaPlayerCard, remoteDpad } from '../src/shared/composition/templates';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import { compositionSymbol } from '../src/shared/composition/workspace';

const file = 'src/preview2/fixtures/device-controls.json';
const json = JSON.parse(readFileSync(file, 'utf8'));
const doc = json.document as CompositionDocument;
const page = doc.pages.find(page => page.id === 'page-remote')!;
const symbol = compositionSymbol;
const ref = (template: typeof mediaPlayerCard, id: string, installed: ReturnType<typeof withTemplates>['installed'], entityId: string, name: string): CompositionNode => templateRef(template, id, installed.get(template.id)!, { entityId, name });
doc.componentLibrary = doc.componentLibrary?.filter(entry => !['tpl-media-player-card', 'tpl-remote-dpad'].includes(entry.id));
if (doc.stateStyles) doc.stateStyles = { ...doc.stateStyles, styles: doc.stateStyles.styles.filter(style => style.id !== 'media-player') };
const installed = withTemplates(doc, [{ template: mediaPlayerCard, entityId: 'media_player.demo_unit' }, { template: remoteDpad, entityId: 'remote.demo_unit' }]);
const card = ref(mediaPlayerCard, 'demo-media-card', installed.installed, 'media_player.demo_unit', 'Example Speaker');
const pad = ref(remoteDpad, 'demo-remote-pad', installed.installed, 'remote.demo_unit', 'Example Remote');
const text = (id: string, title: string): CompositionNode => ({ id, title, type: 'text', layout: { span: 1 }, props: { value: { type: 'literal', value: title }, style: 'body', unavailableText: 'Unavailable' } });
const tile = (id: string, title: string, icon: string): CompositionNode => ({ id, title, type: 'state-tile', layout: { span: 1 }, icon: symbol(icon), binding: { entityId: 'switch.demo_sync', styleId: 'demo-switch' }, props: {} });
const app = (): CompositionNode => {
  const node = tile('demo-app-one', 'Movies', 'play.tv') as Extract<CompositionNode, { type: 'state-tile' }>;
  return { ...node, props: {
    artwork: { type: 'static-path', path: '/local/images/demo-movies.png', placement: 'fill', fit: 'contain', background: { type: 'solid-rgb', red: 255, green: 255, blue: 255 } },
    bodyDiscId: 'demo-app-launch', discs: [{ id: 'demo-app-launch', icon: symbol('play.fill'), label: 'Launch', namesTile: true, action: { type: 'call-service', domain: 'script', service: 'demo_launch_app' } }],
  } };
};
const tabs = ['Controls', 'Apps', 'Devices', 'Sync'];
const localId = 'demo-remote-tabs';
const sheet = { id: 'demo-media-sheet', title: 'Media Remote', type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, children: [
  { id: 'demo-remote-tabs', title: 'Media Remote', type: 'local-tabs', layout: { span: 1 }, props: { stateId: localId, transition: 'canonical-swap@1' }, tabs: [
    { id: 'controls', label: tabs[0], children: [ref(remoteDpad, 'demo-sheet-pad', installed.installed, 'remote.demo_unit', 'Example Remote')] },
    { id: 'apps', label: tabs[1], children: [{ id: 'demo-app-grid', title: 'Apps', type: 'tile-grid', layout: { span: 1 }, props: { minimum: 'tile-dynamic-type@1', maxColumns: 3, spacing: { type: 'token', name: 'm' }, equalRowHeights: true, shortRow: 'leading', fold: 'page' }, children: [app(), tile('demo-app-two', 'Music', 'music.note')] }] },
    { id: 'devices', label: tabs[2], children: [tile('demo-device-one', 'Game Console', 'gamecontroller'), tile('demo-device-two', 'Computer', 'desktopcomputer')] },
    { id: 'sync', label: tabs[3], children: [tile('demo-sync', 'Sync', 'lightbulb'), text('demo-sync-note', 'Sync controls')] },
  ] },
] } as CompositionNode;
page.components = [card, pad, { id: 'demo-open-sheet', title: 'Controls / Apps / Devices / Sync', type: 'primary-button', layout: { span: 1 }, props: {}, icon: symbol('gamecontroller'), action: { type: 'present', modalId: 'modal-media-demo', arguments: {}, ifPresented: 'reject' } }];
const baseModal = doc.modals.find(modal => modal.id === 'modal-demo')!;
doc.modals = [...doc.modals.filter(modal => modal.id !== 'modal-media-demo'), { ...baseModal, id: 'modal-media-demo', title: 'Media Remote', icon: symbol('gamecontroller'), presentation: { ...baseModal.presentation, width: 'page' }, components: [sheet] }];
doc.dataSources = doc.dataSources.filter(source => !['demo-provider', 'demo-remote'].includes(source.id));
if (!doc.dataSources.some(source => source.id === 'demo-sync-source')) doc.dataSources.push({ id: 'demo-sync-source', kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_sync' } });
doc.componentLibrary = installed.document.componentLibrary;
doc.stateStyles = { type: 'state-styles@1', styles: [...(installed.document.stateStyles?.styles ?? []).filter(style => style.id !== 'demo-switch'), { id: 'demo-switch', name: 'Switch', domain: 'switch', rules: [{ states: ['on'], class: 'resting', active: true, text: 'On' }, { states: ['off'], class: 'resting', active: false, text: 'Off' }], fallback: { class: 'unknown', active: false, text: 'Unavailable' } }] };
doc.localState = [...(installed.document.localState ?? []).filter(field => field.id !== localId), { id: localId, type: 'choice', initial: 'controls', options: tabs.map((label, index) => ({ id: ['controls', 'apps', 'devices', 'sync'][index], label })) }];
writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
