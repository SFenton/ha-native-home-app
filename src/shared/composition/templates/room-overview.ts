import type { Operand } from '../expression';
import type { CompositionNode } from '../schema';
import type { PipelineStep } from '../pipeline/schema';
import { defineTemplate, literal, rgb, symbol, token } from './parts';
import { lightPower, sensorReading } from './power-styles';

const field = (path: string[]): Operand => ({ type: 'item', path });
const number = (value: number): Operand => literal(value);
const state = (name: string): Operand => ({ type: 'choose', cases: [{ when: { type: 'in', value: field(['state']), in: [literal(name)] }, then: number(1) }], otherwise: number(0) });
const dead = (): Operand => ({ type: 'choose', cases: [{ when: { type: 'in', value: field(['state']), in: [literal('unavailable'), literal('unknown')] }, then: number(1) }], otherwise: number(0) });
const compare = (name: string): Operand => ({ type: 'choose', cases: [{ when: { type: 'compare', op: 'above', left: field([name]), right: number(0) }, then: literal(true) }], otherwise: literal(false) });
const steps: PipelineStep[] = [
  { id: 'lit', op: 'running-sum', value: state('on'), into: 'lit', nullPropagates: false },
  { id: 'dead', op: 'running-sum', value: dead(), into: 'dead', nullPropagates: false },
  { id: 'max', op: 'annotate', fields: { lit: { aggregate: 'max', value: field(['lit']) }, dead: { aggregate: 'max', value: field(['dead']) } } },
  { id: 'first', op: 'first' },
  { id: 'text', op: 'map', fields: { lit: field(['lit']), text: { type: 'choose', cases: [
    { when: { type: 'compare', op: 'above', left: field(['lit']), right: number(0) }, then: { type: 'format', pattern: '{lit} On', args: { lit: field(['lit']) } } },
    { when: { type: 'compare', op: 'above', left: field(['dead']), right: number(0) }, then: literal('Unavailable') },
  ], otherwise: literal('All Off') } } },
];
const read = (sourceId: string, path: string[], as: 'string' | 'number' = 'string') => ({ type: 'read' as const, from: { type: 'source' as const, sourceId, path }, as, missing: 'unavailable' as const });
const tile = (id: string, title: string, entityId: string, styleId: string, icon: string): CompositionNode => ({ id, title, type: 'state-tile', layout: { span: 1 }, icon: symbol(icon), binding: { entityId, styleId }, props: {} });
export const roomOverview = defineTemplate({
  id: 'tpl-room-overview', category: 'layout', name: 'Room Overview', description: 'A generic overview of two lights and a sensor.', glyph: 'layout-grid', accepts: ['light'], quickAdd: [], styles: [lightPower, sensorReading],
  sample: { entityId: 'light.demo_lamp', name: 'Room', states: ['on', 'off', 'unavailable'], entities: { second: { entityId: 'light.demo_second', name: 'Second Light', states: ['off', 'on', 'unavailable'] }, sensor: { entityId: 'sensor.demo_temperature', name: 'Temperature', states: ['21.5', '22', 'unavailable'] } } },
  questions: [
    { param: 'title', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'room', field: 'props/header' }, { node: 'room', field: 'title' }] },
    { param: 'first', kind: 'entity-id', label: 'First Light', role: 'entity', fields: [{ source: 'flow-lights', field: 'inputs/request/entityIds/0/value' }, { node: 'first-tile', field: 'binding/entityId' }] },
    { param: 'second', kind: 'entity-id', label: 'Second Light', role: 'entity', fields: [{ source: 'flow-lights', field: 'inputs/request/entityIds/1/value' }, { node: 'second-tile', field: 'binding/entityId' }] },
    { param: 'sensor', kind: 'entity-id', label: 'Sensor', role: 'entity', fields: [{ source: 'src-sensor', field: 'entityId/value' }, { node: 'sensor-tile', field: 'binding/entityId' }] },
  ],
  entry: { id: 'tpl-room-overview', name: 'Room Overview',
    sources: [{ id: 'src-sensor', kind: 'ha-entity', entityId: literal('sensor.example') }],
    flows: [{ id: 'flow-lights', kind: 'model', model: 'pipeline@1', inputs: { title: 'Lights', parameters: [], request: { type: 'entities', entityIds: [literal('light.example'), literal('light.demo_second')], attributes: [] }, steps, output: { kind: 'record' }, schema: { kind: 'object', fields: { lit: { shape: { kind: 'union', of: [{ kind: 'number' }, { kind: 'null' }] } }, text: { shape: { kind: 'union', of: [{ kind: 'string' }, { kind: 'null' }] } } } } } }],
    node: { id: 'room', title: 'Room', type: 'section', layout: { span: 1 }, props: { header: 'Room', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: token('m') }, children: [
      { id: 'rail', title: 'Status', type: 'status-rail', layout: { span: 1 }, props: {}, children: [
        { id: 'lights', title: 'Lights', type: 'status-pill', layout: { span: 1 }, icon: symbol('lightbulb'), props: { value: { type: 'expr', value: read('flow-lights', ['text']), fallback: 'Unavailable' }, unavailableText: 'Unavailable', fill: { type: 'conditional', cases: [{ when: { type: 'compare', op: 'above', left: read('flow-lights', ['lit'], 'number'), right: number(0) }, then: rgb(122, 74, 0) }], otherwise: { type: 'standard' } } } },
        { id: 'temperature', title: 'Temperature', type: 'status-pill', layout: { span: 1 }, icon: symbol('thermometer'), props: { value: read('src-sensor', ['state']), unavailableText: 'Unavailable' } },
      ] },
      { id: 'tiles', title: 'Devices', type: 'tile-grid', layout: { span: 1 }, props: { minimum: 'tile-dynamic-type@1', maxColumns: 4, spacing: token('m'), equalRowHeights: true, shortRow: 'share', fold: 'page' }, children: [tile('first-tile', 'First Light', 'light.example', 'light-power', 'lightbulb'), tile('second-tile', 'Second Light', 'light.demo_second', 'light-power', 'lightbulb'), tile('sensor-tile', 'Temperature', 'sensor.example', 'sensor-reading', 'thermometer')] },
    ] },
  },
});
