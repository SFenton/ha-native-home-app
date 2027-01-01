import { LIGHT_FADE_SECONDS } from '../commit-fade';
import { lightSubtitle, lightSwipeValue, lightSwipeEnabled } from '../light-operands';
import { defineTemplate, is, literal, SOURCE, symbol } from './parts';
import { lightPower } from './power-styles';

const service = (name: string, data = false) => ({
  type: 'call-service' as const, domain: 'light', service: name, target: { entity_id: literal('light.example') },
  ...(data ? { data: { type: 'object' as const, fields: { brightness_pct: { type: 'control' as const }, transition: literal(LIGHT_FADE_SECONDS) } } } : {}),
});
export const lightTile = defineTemplate({
  id: 'tpl-light-tile', category: 'lighting', name: 'Light Tile', description: 'A light with Power and a brightness swipe.', glyph: 'lightbulb',
  accepts: ['light'], quickAdd: ['light'], styles: [lightPower],
  sample: { entityId: 'light.demo_lamp', name: 'Light', states: ['off', 'on', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Light', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/swipe/action/target/entity_id/value' }, { node: 'tile', field: 'props/swipe/zeroAction/target/entity_id/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Light', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: () => 'lightbulb', fields: [{ node: 'tile', field: 'icon/name' }] },
    { param: 'swipeEnabled', kind: 'value', label: 'Swipe Enabled', role: 'option', fields: [{ node: 'tile', field: 'props/swipe/enabledWhen' }] },
    { param: 'swipeFollow', kind: 'value', label: 'Linked Lights', role: 'option', fields: [{ node: 'tile', field: 'props/swipe/follow' }] },
  ],
  entry: { id: 'tpl-light-tile', name: 'Light Tile', sources: [{ id: SOURCE, kind: 'ha-entity', entityId: literal('light.example') }],
    node: { id: 'tile', title: 'Light', type: 'state-tile', layout: { span: 1 }, icon: symbol('lightbulb'), binding: { entityId: 'light.example', styleId: 'light-power' },
      props: { glyphPlacement: 'leading', subtitle: { type: 'expr', value: lightSubtitle() }, swipe: {
        axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, value: lightSwipeValue(), action: service('turn_on', true), zeroAction: service('turn_off'),
        commit: 'release', detent: 10, haptic: 'detent', band: true, rest: 'grabber', zeroWord: 'Off', label: 'brightness', format: '{value}%', enabledWhen: lightSwipeEnabled(),
      } }, filledWhen: is('on') } },
});
