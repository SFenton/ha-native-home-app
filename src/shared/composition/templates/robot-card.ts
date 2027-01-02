import type { CompositionNode } from '../schema';
import { defineTemplate, entitySource, is, literal, SOURCE, symbol } from './parts';
import type { StateStyleDefinition } from '../state-styles';

const EXAMPLE = 'vacuum.example_robot';
const node = (id: string, type: string, props: object, extra = {}): CompositionNode => ({ id, title: id, type, layout: { span: 1 }, props, ...extra } as CompositionNode);
const call = (service: string) => ({ type: 'call-service' as const, domain: 'vacuum', service, target: { entity_id: literal(EXAMPLE) } });
export const robotStyle: StateStyleDefinition = { id: 'robot-vacuum', name: 'Robot', domain: 'vacuum', rules: [
  { states: ['docked'], text: 'Docked', icon: 'house', class: 'resting', active: false }, { states: ['cleaning'], text: 'Cleaning', icon: 'play', class: 'in-progress', active: true }, { states: ['paused'], text: 'Paused', icon: 'pause', class: 'warning', active: true }, { states: ['returning'], text: 'Returning', icon: 'arrow.right', class: 'in-progress', active: true }, { states: ['error'], text: 'Error', icon: 'exclamationmark.triangle', class: 'error', active: false },
], fallback: { text: 'Unavailable', icon: 'circle', class: 'unknown', active: false } };
export const robotControls = () => [
  node('tile', 'state-tile', { glyphPlacement: 'leading', discs: [
    { id: 'start', holdsProgress: false, namesTile: false, icon: symbol('play'), label: 'Start / Pause', action: { type: 'conditional', cases: [{ when: is('cleaning'), then: call('pause') }], otherwise: call('start') } },
    { id: 'dock', holdsProgress: false, namesTile: false, icon: symbol('house'), label: 'Dock', action: call('return_to_base') },
  ] }, { title: 'Robot', icon: symbol('robotic.vacuum'), binding: { entityId: EXAMPLE, styleId: 'robot-vacuum' } }),
  node('fan', 'bound-control', { kind: 'choice', face: 'dropdown', unavailableText: 'Unavailable', options: [{ id: 'quiet', label: 'Quiet', selectedWhen: { type: 'compare', left: literal('quiet'), op: 'eq', right: literal('quiet') }, action: { ...call('set_fan_speed'), data: { type: 'object', fields: { fan_speed: literal('quiet') } } } }, { id: 'max', label: 'Max', selectedWhen: { type: 'compare', left: literal('max'), op: 'eq', right: literal('max') }, action: { ...call('set_fan_speed'), data: { type: 'object', fields: { fan_speed: literal('max') } } } }], optionsFrom: { from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'fan_speed_list'] }, current: { type: 'read', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'fan_speed'] }, as: 'string', missing: 'unavailable' }, labels: 'title-case', action: { ...call('set_fan_speed'), data: { type: 'object', fields: { fan_speed: { type: 'control' } } } } } }, { title: 'Fan speed', visibleWhen: { type: 'compare', left: { type: 'list-count', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'fan_speed_list'] } }, op: 'above', right: literal(1) } }),
];
export const robotCard = defineTemplate({
  id: 'robot-card', category: 'cleaning', name: 'Vacuum / Robot Card', shortName: 'Robot Card', description: 'A generic robot state tile and companion sheet.', glyph: 'robotic.vacuum', accepts: ['vacuum'], quickAdd: ['vacuum'], styles: [robotStyle], sample: { entityId: EXAMPLE, name: 'Robot', states: ['docked', 'cleaning', 'paused', 'returning', 'error', 'unavailable'] }, companion: { param: 'opens', templateId: 'robot-sheet' },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Robot', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/discs/0/action/cases/0/then/target/entity_id/value' }, { node: 'tile', field: 'props/discs/0/action/otherwise/target/entity_id/value' }, { node: 'tile', field: 'props/discs/1/action/target/entity_id/value' }, { node: 'fan', field: 'props/options/0/action/target/entity_id/value' }, { node: 'fan', field: 'props/options/1/action/target/entity_id/value' }, { node: 'fan', field: 'props/optionsFrom/action/target/entity_id/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'opens', kind: 'value', label: 'Details sheet', role: 'option', fields: [{ node: 'tile', field: 'action/type' }] },
  ],
  entry: { id: 'robot-card', name: 'Vacuum / Robot Card', sources: [entitySource(EXAMPLE)], node: node('root', 'stack', { axis: 'vertical', spacing: { type: 'token', name: 'xs' } }, { children: robotControls().map((item, i) => i === 0 ? { ...item, action: { type: 'push', pageId: 'page-home', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } } as CompositionNode : item) }) },
});
