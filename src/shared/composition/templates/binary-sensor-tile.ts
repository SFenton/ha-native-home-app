import { defineTemplate, literal, SOURCE, symbol } from './parts';
import { stylePresets } from '../state-style-presets';

const detectors = ['smoke', 'gas', 'carbon_monoxide', 'moisture', 'problem', 'tamper', 'safety'];
const notices = ['battery', 'heat', 'cold', 'update'];
const look = (deviceClass?: string) => deviceClass && detectors.includes(deviceClass) ? 'detector' : deviceClass === 'connectivity' ? 'connectivity' : 'notice';
const icon = (deviceClass?: string) => ({ smoke: 'smoke.fill', gas: 'aqi.medium', carbon_monoxide: 'aqi.medium', moisture: 'drop.fill', problem: 'exclamationmark.triangle', tamper: 'shield.lefthalf.filled', safety: 'shield.lefthalf.filled', connectivity: 'wifi', battery: 'battery.25percent', heat: 'thermometer.sun', cold: 'thermometer.snowflake', update: 'arrow.down.circle' }[deviceClass ?? ''] ?? 'sensor.fill');

export const binarySensorTile = defineTemplate({
  id: 'binary-sensor-tile', category: 'sensors', name: 'Binary Sensor Tile', description: 'A sensor with a detector, notice, or connectivity look.', glyph: 'activity',
  accepts: ['binary_sensor'], quickAdd: ['binary_sensor'], quickAddClasses: ['smoke', 'gas', 'carbon_monoxide', 'moisture', 'problem', 'tamper', 'safety', 'connectivity', 'battery', 'heat', 'cold', 'update'],
  styles: stylePresets.filter(style => ['binary-detector', 'binary-notice', 'binary-connectivity'].includes(style.id)),
  sample: { entityId: 'binary_sensor.example', name: 'Sensor', states: ['off', 'on', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Sensor', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Sensor', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: entity => icon(entity.deviceClass), fields: [{ node: 'tile', field: 'icon/name' }] },
    { param: 'look', kind: 'value', label: 'Look', role: 'option', options: [{ value: 'detector', label: 'Detector' }, { value: 'notice', label: 'Notice' }, { value: 'connectivity', label: 'Connectivity' }], initial: entity => look(entity.deviceClass), fields: [] },
    { param: 'style', kind: 'value', label: 'Style', role: 'style', initial: entity => `binary-${look(entity.deviceClass)}`, fields: [{ node: 'tile', field: 'binding/styleId' }] },
  ],
  entry: { id: 'binary-sensor-tile', name: 'Binary Sensor Tile', sources: [{ id: SOURCE, kind: 'ha-entity', entityId: literal('binary_sensor.example') }],
    node: { id: 'tile', title: 'Sensor', type: 'state-tile', layout: { span: 1 }, icon: symbol('sensor.fill'), binding: { entityId: 'binary_sensor.example', styleId: 'binary-notice' }, props: {} } },
});
export const binarySensorLook = look;
