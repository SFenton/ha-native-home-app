import { defineTemplate, is, literal, SOURCE, symbol } from './parts';
import { lightPower, switchPower, booleanPower } from './power-styles';

export const powerTile = defineTemplate({
  id: 'tpl-power-tile', category: 'power', name: 'Switch / Power Tile', shortName: 'Switch / Power', description: 'Turns a switch, input boolean or light on and off.', glyph: 'power',
  accepts: ['switch', 'input_boolean', 'light'], quickAdd: ['switch', 'input_boolean'], styles: [switchPower, booleanPower, lightPower],
  sample: { entityId: 'switch.demo_switch', name: 'Power', states: ['off', 'on', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Entity', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'power-tile', field: 'binding/entityId' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Power', fields: [{ node: 'power-tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: ({ entityId }) => entityId.startsWith('light.') ? 'lightbulb' : 'power', fields: [{ node: 'power-tile', field: 'icon/name' }] },
    { param: 'styleId', kind: 'value', label: 'Style', role: 'style', initial: ({ entityId }) => entityId.startsWith('light.') ? 'light-power' : entityId.startsWith('input_boolean.') ? 'boolean-power' : 'switch-power', fields: [{ node: 'power-tile', field: 'binding/styleId' }] },
  ],
  entry: { id: 'tpl-power-tile', name: 'Switch / Power Tile', sources: [{ id: SOURCE, kind: 'ha-entity', entityId: literal('switch.example') }],
    node: { id: 'power-tile', title: 'Power', type: 'state-tile', layout: { span: 1 }, icon: symbol('power'), binding: { entityId: 'switch.example', styleId: 'switch-power' },
      props: { glyphPlacement: 'leading' }, filledWhen: is('on') } },
});
