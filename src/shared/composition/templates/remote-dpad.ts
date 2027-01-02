import type { Operand, Predicate } from '../expression';
import type { CompositionNode } from '../schema';
import { defineTemplate, entitySource, insets, is, literal, rgb, SOURCE, symbol, token } from './parts';

const EXAMPLE = 'remote.example_tv', KEYBOARD = 'tpl-remote-dpad-keyboard';
const active = is('on');
const control = { type: 'control' as const };
const service = (service: string, command?: Operand) => ({ type: 'call-service' as const, domain: 'remote', service, target: { entity_id: literal(EXAMPLE) }, ...(command ? { data: { type: 'object' as const, fields: { command } } } : {}) });
const target = (node: string, field = 'action') => ({ node, field: `${field}/target/entity_id/value` });
const key = (id: string, title: string, icon: string, command: string, hold = false): CompositionNode => ({ id, title, type: 'bound-control', layout: { span: 1 }, icon: symbol(icon), props: { kind: 'button', surface: 'key', unavailableText: 'Unavailable', ...(hold ? { holdRepeat: { initialDelayMs: 400, repeatIntervalMs: 150 } } : {}) }, action: service('send_command', { type: 'map', of: literal('dpad'), cases: [{ equals: 'dpad', then: literal(command) }, { equals: 'words', then: literal(({ DPAD_UP: 'up', DPAD_DOWN: 'down', DPAD_LEFT: 'left', DPAD_RIGHT: 'right', DPAD_CENTER: 'select', BACK: 'back', HOME: 'home', MEDIA_PLAY_PAUSE: 'play' } as Record<string, string>)[command] ?? command) }, { equals: 'menu', then: literal(({ BACK: 'menu', MEDIA_PLAY_PAUSE: 'play_pause', DPAD_CENTER: 'select', DPAD_UP: 'up', DPAD_DOWN: 'down', DPAD_LEFT: 'left', DPAD_RIGHT: 'right' } as Record<string, string>)[command] ?? command.toLowerCase()) }], otherwise: literal(command) }), enabledWhen: { condition: active, whenUnknown: 'disabled' } });
const local = (value: boolean) => ({ type: 'set-local' as const, stateId: KEYBOARD, value: { type: 'boolean' as const, value } });
const localRead = { type: 'read' as const, from: { type: 'local-state' as const, stateId: KEYBOARD }, as: 'boolean' as const, missing: 'unavailable' as const };
const localOn: Predicate = { type: 'compare', op: 'eq', left: localRead, right: literal(true) };
const keyboard = { id: 'remote-keyboard', title: 'Keyboard', type: 'bound-control', layout: { span: 1 }, icon: symbol('keyboard'), props: { kind: 'toggle', surface: 'key', key: { size: 'compact' }, isOn: localOn, unavailableText: 'Unavailable' }, onAction: local(true), offAction: local(false) } as CompositionNode;
export const remoteDpad = defineTemplate({
  id: 'tpl-remote-dpad', category: 'media', name: 'Remote D-Pad', shortName: 'Remote', description: 'A cross-shaped remote with power, navigation and optional text entry.', glyph: 'gamepad-2',
  accepts: ['remote'], quickAdd: ['remote'], styles: [], localState: [{ id: KEYBOARD, type: 'boolean', initial: false }], sample: { entityId: 'remote.example_tv', name: 'Example Remote', states: ['on', 'off', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Remote', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, ...['remote-up', 'remote-left', 'remote-select', 'remote-right', 'remote-down', 'remote-back', 'remote-home', 'remote-play', 'remote-text'].map(node => target(node)), target('remote-power', 'onAction'), target('remote-power', 'offAction')] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'remote-name', field: 'props/value/value' }] },
    { param: 'keys', kind: 'value', label: 'Key spelling', role: 'option', initial: () => 'dpad', options: [{ value: 'dpad', label: 'DPAD_UP, BACK' }, { value: 'words', label: 'up, back' }, { value: 'menu', label: 'up, menu' }], fields: ['remote-up', 'remote-left', 'remote-select', 'remote-right', 'remote-down', 'remote-back', 'remote-home', 'remote-play'].map(node => ({ node, field: 'action/data/fields/command/of/value' })) },
    { param: 'keyboard', kind: 'state-id', label: 'Keyboard state', role: 'state', fields: [{ node: 'remote-keyboard', field: 'onAction/stateId' }, { node: 'remote-keyboard', field: 'offAction/stateId' }, { node: 'remote-keyboard', field: 'props/isOn/left/from/stateId' }, { node: 'remote-text', field: 'visibleWhen/of/0/left/from/stateId' }] },
  ],
  entry: { id: 'tpl-remote-dpad', name: 'Remote D-Pad', sources: [entitySource(EXAMPLE)], node: {
    id: 'remote-pad', title: 'Remote', type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', align: 'center', spacing: token('s'), padding: insets(12, 12), surface: { type: 'module', density: 'thin' } },
    children: [
      { id: 'remote-head', title: 'Remote', type: 'stack', layout: { span: 1 }, props: { axis: 'horizontal', distribution: 'spread', spacing: token('s') }, children: [
        { id: 'remote-name', title: 'Remote', type: 'text', layout: { span: 1 }, props: { value: literal('Remote'), style: 'headline', unavailableText: 'Unavailable' } },
        { id: 'remote-power', title: 'Power', type: 'bound-control', layout: { span: 1 }, icon: symbol('power'), props: { kind: 'toggle', surface: 'key', key: { size: 'compact', activeFill: rgb(48, 209, 88) }, isOn: { type: 'compare', op: 'above', left: { type: 'count', of: [{ test: active }] }, right: literal(0) }, unavailableText: 'Unavailable' }, onAction: service('turn_on'), offAction: service('turn_off') },
      ] },
      key('remote-up', 'Up', 'chevron.up', 'DPAD_UP', true),
      { id: 'remote-middle', title: 'Directions', type: 'stack', layout: { span: 1 }, props: { axis: 'horizontal', spacing: token('s'), distribution: 'spread' }, children: [key('remote-left', 'Left', 'chevron.left', 'DPAD_LEFT', true), key('remote-select', 'Select', 'circle', 'DPAD_CENTER'), key('remote-right', 'Right', 'chevron.right', 'DPAD_RIGHT', true)] },
      key('remote-down', 'Down', 'chevron.down', 'DPAD_DOWN', true),
      { id: 'remote-nav', title: 'Navigation', type: 'stack', layout: { span: 1 }, props: { axis: 'horizontal', spacing: token('s'), distribution: 'spread' }, children: [key('remote-back', 'Back', 'arrow.left', 'BACK'), key('remote-home', 'Home', 'house', 'HOME'), key('remote-play', 'Play / Pause', 'play.fill', 'MEDIA_PLAY_PAUSE'), keyboard] },
      { id: 'remote-text', title: 'Text', type: 'bound-control', layout: { span: 1 }, props: { kind: 'text-submit', input: { placeholder: 'Text or command', submitLabel: 'Send', maxLength: 100 }, unavailableText: 'Unavailable' }, action: service('send_command', control), visibleWhen: { type: 'all', of: [localOn, active] }, enabledWhen: { condition: active, whenUnknown: 'disabled' } },
    ],
  } },
});
