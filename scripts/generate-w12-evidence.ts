import { readFileSync, writeFileSync } from 'node:fs';
import { createCompositionPage } from '../src/shared/composition/workspace';
import { installTemplate, roomOverview, templateRef } from '../src/shared/composition/templates';
import type { CompositionDocument } from '../src/shared/composition/schema';

const file = new URL('../src/preview2/fixtures/w12-evidence.json', import.meta.url);
const document = JSON.parse(readFileSync(file, 'utf8')) as CompositionDocument;
const page = (id: string, title: string) => ({ ...createCompositionPage(id), title });
const push = (pageId: string) => ({ type: 'push' as const, pageId, arguments: {}, origin: 'sender' as const, duplicate: 'reuse-nearest' as const });
const symbol = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
const literal = (value: string) => ({ type: 'literal' as const, value });
const pill = (id: string, title: string, value: string, tone: 'neutral' | 'ok' | 'warning' | 'danger', fill?: { type: 'solid-rgb'; red: number; green: number; blue: number }, badge?: number) => ({ id, title, type: 'status-pill' as const, layout: { span: 1 }, icon: symbol(id === 'lights' ? 'lightbulb' : id === 'idle' ? 'moon' : id === 'unavailable' ? 'exclamationmark.circle' : 'bell'), props: { value: literal(value), detail: literal(''), tone, unavailableText: 'Unavailable', ...(fill ? { fill } : {}), announcement: 'none' as const }, ...(badge === undefined ? {} : { badge: { type: 'value' as const, value: { type: 'literal' as const, value: badge } } }) });
const item = (path: string[]) => ({ type: 'item' as const, path });
const read = { type: 'read' as const, from: { type: 'source' as const, sourceId: 'page-visits', path: ['lastVisitedAt'], key: item(['pageId']) }, as: 'string' as const, missing: 'unavailable' as const };
const rooms = page('page-rooms', 'Rooms');
rooms.components = [{ id: 'rooms-grid', title: 'Rooms', type: 'repeat', layout: { span: 1 }, props: { providerId: 'rooms', axis: 'vertical', spacing: { type: 'token', name: 'm' }, loadingText: 'Loading', emptyText: 'No rooms', unavailableText: 'Unavailable', errorText: 'Error', staleText: 'Out of date', layout: 'grid', key: ['pageId'], grid: { minItemWidth: 150, maxColumns: 4, itemAspectRatio: 1.18 }, order: [{ value: read, kind: 'date', direction: 'descending' }] }, children: [{ id: 'room-tile', title: 'Room', type: 'navigation-tile', layout: { span: 1 }, icon: { type: 'bound-symbol', value: item(['icon']), fallback: symbol('house') }, props: { selected: 'navigation-path', title: { type: 'expr', value: item(['title']) }, subtitle: { type: 'expr', value: item(['hint']) }, presentation: { layout: 'anchored-bottom', titleLines: 2, fill: { type: 'bound-color', value: item(['fill']), fallback: { type: 'solid-rgb', red: 13, green: 132, blue: 87 }, exact: true }, bodyHint: { type: 'expr', value: item(['hint']) } } }, action: { type: 'dismiss-then-push', destination: push('page-a') } }] }];
const roomTile = rooms.components[0];
if (roomTile.type === 'repeat' && roomTile.children[0].type === 'navigation-tile') roomTile.children[0].action = { type: 'dismiss-then-push', destination: { ...push('page-a'), pageId: item(['pageId']) } };
document.componentLibrary = document.componentLibrary?.filter(entry => entry.id !== roomOverview.id);
const installed = installTemplate(document, roomOverview);
const result = installed.document;
const present = { type: 'present' as const, modalId: 'modal-profile', arguments: {}, ifPresented: 'reject' as const };
result.navigation.chrome.groups = [
  { id: 'shell', placement: 'leading', horizontal: 'separate-circles@1', vertical: 'shared@1', items: [{ id: 'menu', type: 'shell-menu', label: 'Sections', icon: symbol('line.3.horizontal'), visibility: 'root-when-menu-available' }, { id: 'alerts', type: 'button', label: 'Alerts', menuLabel: 'Alerts', icon: symbol('bell'), visibility: 'always', priority: 'normal', rail: 'eligible', action: present, badge: { type: 'value', value: { type: 'literal', value: 3 } } }] },
  { id: 'profile', placement: 'trailing', horizontal: 'separate-circles@1', vertical: 'shared@1', items: [{ id: 'header', type: 'shell-header', visibility: 'always', leading: [{ id: 'quickLinks.open', label: 'Quick Links', menuLabel: 'Quick Links', icon: symbol('square.grid.2x2'), action: present }], trailing: [], profile: { label: 'Profile', menuLabel: 'Your Summary', action: present, look: 'photo', badge: { type: 'value', value: { type: 'literal', value: 5 }, spoken: { type: 'literal', value: '5 items need attention' } } } }] },
];
const modal = page('modal-profile', 'Profile');
const { navigation: _navigation, ...modalFields } = modal;
result.modals = [{ ...modalFields, toolbar: { type: 'replace', groups: [] }, layout: { type: 'column', padding: { top: { type: 'token', name: 'm' }, leading: { type: 'token', name: 'm' }, bottom: { type: 'token', name: 'm' }, trailing: { type: 'token', name: 'm' } }, spacing: { type: 'token', name: 'm' }, maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' }, presentation: { type: 'sheet', width: 'page', height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'root-only', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } } } as CompositionDocument['modals'][number]];
result.pages = [result.pages[0], rooms, ...['a', 'b', 'c', 'd', 'e', 'f'].map(id => page(`page-${id}`, id.toUpperCase()))];
result.pages[2].components = [templateRef(roomOverview, 'overview', installed.installed, { entities: { first: 'light.demo_a', second: 'light.demo_b', sensor: 'sensor.demo_temperature' } })];
result.pages[0].components = result.pages[0].components.filter(node => node.id !== 'open-rooms');
result.pages[0].components = [{ id: 'rail', title: 'Status', type: 'status-rail', layout: { span: 1 }, props: {}, children: [
  pill('lights', 'Lights', 'On', 'ok', { type: 'solid-rgb', red: 95, green: 53, blue: 16 }),
  pill('idle', 'Idle', 'Idle', 'neutral'),
  pill('unavailable', 'Unavailable', 'Unavailable', 'danger'),
  pill('badge', 'Badge', 'Ready', 'neutral', undefined, 3),
] }, ...result.pages[0].components.filter(node => node.id !== 'rail')];
result.pages[0].components.push({ id: 'open-rooms', title: 'Rooms', type: 'navigation-tile', layout: { span: 1 }, icon: symbol('house'), props: { selected: 'navigation-path', subtitle: literal('') }, action: push('page-rooms') });
writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
