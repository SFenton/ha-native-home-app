import type { Operand, Predicate } from '../expression';
import type { CompositionNode } from '../schema';
import type { StateStyleDefinition } from '../state-styles';
import { defineTemplate, entitySource, insets, is, literal, rgb, SOURCE, symbol, token } from './parts';

const EXAMPLE = 'media_player.example_speaker';
const read = (key: string, as: 'number' | 'string' | 'boolean' | 'list' = 'string'): Operand => ({ type: 'read', from: { type: 'source', sourceId: SOURCE, path: ['attributes', key] }, as, missing: 'unavailable' });
const exists = (key: string): Predicate => ({ type: 'exists', value: read(key, 'number') });
const service = (service: string, fields?: Record<string, Operand>) => ({ type: 'call-service' as const, domain: 'media_player', service, target: { entity_id: literal(EXAMPLE) }, ...(fields ? { data: { type: 'object' as const, fields } } : {}) });
const target = (node: string, field: string) => ({ node, field: `${field}/target/entity_id/value` });
const control = { type: 'control' as const };
const count = (test: Predicate): Operand => ({ type: 'count', of: [{ test }] });
const feature = (bit: number): Predicate => ({ type: 'compare', op: 'eq', left: { type: 'math', op: 'truncate', args: [{ type: 'math', op: 'divide', args: [{ type: 'math', op: 'subtract', args: [read('supported_features', 'number'), { type: 'math', op: 'multiply', args: [{ type: 'math', op: 'truncate', args: [{ type: 'math', op: 'divide', args: [read('supported_features', 'number'), literal(bit * 2)] }] }, literal(bit * 2)] }] }, literal(bit)] }] }, right: literal(1) });
const active = is('playing', 'paused', 'idle', 'on');
const title = read('media_title'), artist = read('media_artist');
const subtitle = { type: 'expr' as const, value: { type: 'choose' as const, cases: [{ when: { type: 'all' as const, of: [{ type: 'exists' as const, value: title }, { type: 'exists' as const, value: artist }] }, then: { type: 'format' as const, pattern: '{title} · {artist}', args: { title, artist } } }], otherwise: title } };
const green = rgb(48, 209, 88);
export const mediaPlayerStyle: StateStyleDefinition = {
  id: 'media-player', name: 'Media Player', domain: 'media_player',
  rules: [{ states: ['playing'], class: 'resting', active: true, text: 'Playing', icon: 'play.fill' }, { states: ['paused'], class: 'resting', active: true, text: 'Paused', icon: 'pause.fill' }, { states: ['idle'], class: 'resting', active: false, text: 'Idle', icon: 'music.note' }, { states: ['on'], class: 'resting', active: true, text: 'On', icon: 'music.note' }, { states: ['off'], class: 'resting', active: false, text: 'Off', icon: 'music.note' }, { states: ['unavailable', 'unknown'], class: 'unknown', active: false, text: 'Unavailable', icon: 'music.note' }],
  fallback: { class: 'unknown', active: false, text: 'Unavailable', icon: 'music.note' },
};
const key = (id: string, title: string, icon: string, action: ReturnType<typeof service>, extra: Partial<CompositionNode> = {}): CompositionNode => ({ id, title, type: 'bound-control', layout: { span: 1 }, icon: symbol(icon), props: { kind: 'button', surface: 'key', key: { size: 'compact' }, unavailableText: 'Unavailable' }, action, ...extra } as CompositionNode);
const toggle = (id: string, title: string, icon: string, onService: string, offService: string, isOn: Predicate, extra: Record<string, unknown> = {}, fields?: Record<string, Operand>): CompositionNode => ({ id, title, type: 'bound-control', layout: { span: 1 }, icon: symbol(icon), props: { kind: 'toggle', surface: 'key', key: { size: 'compact', ...extra }, isOn, unavailableText: 'Unavailable' }, onAction: service(onService, fields && { ...fields, is_volume_muted: literal(true) }), offAction: service(offService, fields && { ...fields, is_volume_muted: literal(false) }) } as CompositionNode);
export const mediaPlayerCard = defineTemplate({
  id: 'tpl-media-player-card', category: 'media', name: 'Media Player Card', shortName: 'Media Player', description: 'Now playing, transport, volume and source for a media player.', glyph: 'music',
  accepts: ['media_player'], quickAdd: ['media_player'], styles: [mediaPlayerStyle], sample: { entityId: 'media_player.example_speaker', name: 'Example Speaker', states: ['playing', 'paused', 'idle', 'off', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Media player', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'media-now', field: 'binding/entityId' }, target('media-previous', 'action'), target('media-play', 'onAction'), target('media-play', 'offAction'), target('media-next', 'action'), target('media-mute', 'onAction'), target('media-mute', 'offAction'), target('media-power', 'onAction'), target('media-power', 'offAction'), target('media-volume', 'action'), target('media-source', 'props/optionsFrom/action'), target('media-source', 'props/options/0/action'), target('media-source', 'props/options/1/action')] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'media-now', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: () => 'music.note', fields: [{ node: 'media-now', field: 'icon/name' }] },
  ],
  entry: { id: 'tpl-media-player-card', name: 'Media Player Card', sources: [entitySource(EXAMPLE)], node: {
    id: 'media-player', title: 'Media Player', type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: token('m'), padding: insets(12, 12), surface: { type: 'module', density: 'thin' } },
    children: [
      { id: 'media-now', title: 'Media Player', type: 'state-tile', layout: { span: 1 }, icon: symbol('music.note'), binding: { entityId: EXAMPLE, styleId: 'media-player' }, props: { artwork: { type: 'entity-picture', sourceId: SOURCE, placement: 'icon' }, subtitle } },
      { id: 'media-keys', title: 'Transport', type: 'stack', layout: { span: 1 }, props: { axis: 'horizontal', spacing: token('s'), distribution: 'spread' }, children: [
        key('media-previous', 'Previous', 'backward.fill', service('media_previous_track'), { visibleWhen: feature(16), whenUnknown: 'show' }),
        toggle('media-play', 'Play', 'play.fill', 'media_play', 'media_pause', is('playing'), { activeIcon: symbol('pause.fill'), activeLabel: 'Pause' }),
        key('media-next', 'Next', 'forward.fill', service('media_next_track'), { visibleWhen: feature(32), whenUnknown: 'show' }),
        toggle('media-mute', 'Mute', 'speaker.slash.fill', 'volume_mute', 'volume_mute', { type: 'compare', op: 'eq', left: read('is_volume_muted', 'boolean'), right: literal(true) }, {}, {}),
        toggle('media-power', 'Power', 'power', 'turn_on', 'turn_off', { type: 'compare', op: 'above', left: count(active), right: literal(0) }, { activeFill: green }),
      ] },
      { id: 'media-volume', title: 'Volume', type: 'bound-control', layout: { span: 1 }, props: { kind: 'slider', range: { min: 0, max: 100, step: 1 }, format: '{value}%', commit: 'release', value: { type: 'math', op: 'round', args: [{ type: 'math', op: 'multiply', args: [read('volume_level', 'number'), literal(100)] }] }, unavailableText: 'Unavailable' }, visibleWhen: exists('volume_level'), action: service('volume_set', { volume_level: { type: 'math', op: 'divide', args: [control, literal(100)] } }) },
      { id: 'media-source', title: 'Source', type: 'bound-control', layout: { span: 1 }, props: { kind: 'choice', face: 'dropdown', unavailableText: 'Unavailable', optionsFrom: { from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'source_list'] }, current: read('source'), labels: 'as-is', action: service('select_source', { source: control }) }, options: ['Streaming', 'TV'].map(value => ({ id: value.toLowerCase(), label: value, selectedWhen: { type: 'compare', op: 'eq', left: read('source'), right: literal(value) }, action: service('select_source', { source: literal(value) }) })) }, visibleWhen: { type: 'compare', op: 'above', left: { type: 'list-count', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'source_list'] } }, right: literal(1) } },
    ],
  } },
});
