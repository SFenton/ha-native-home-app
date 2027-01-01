import type { Operand } from '../expression';
import { stylePreset } from '../state-style-presets';
import { defineTemplate, entitySource, is, literal, SOURCE, symbol } from './parts';

const EXAMPLE = 'cover.example_blind';
const position: Operand = { type: 'read', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'current_position'] }, as: 'number', missing: 'unavailable' };
const known = { type: 'compare' as const, op: 'above' as const, left: position, right: literal(-1) };
export const coverTile = defineTemplate({
  id: 'tpl-cover-tile', category: 'openings', name: 'Blind / Cover Tile', shortName: 'Cover Tile', description: 'A cover tile with a position swipe and a trailing toggle.', glyph: 'blinds', accepts: ['cover'], quickAdd: ['cover'], quickAddExcept: ['garage', 'gate', 'door'], styles: [stylePreset('blind')!],
  sample: { entityId: EXAMPLE, name: 'Blind', states: ['open', 'closed', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Cover', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/swipe/action/target/entity_id/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Blind', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: () => 'blinds.horizontal.closed', fields: [{ node: 'tile', field: 'icon/name' }] },
  ],
  entry: { id: 'tpl-cover-tile', name: 'Blind / Cover Tile', sources: [entitySource(EXAMPLE)], node: { id: 'tile', title: 'Blind', type: 'state-tile', layout: { span: 1 }, icon: symbol('blinds.horizontal.closed'), binding: { entityId: EXAMPLE, styleId: 'blind' }, props: { glyphPlacement: 'leading', swipe: { axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, detent: 10, haptic: 'detent', band: true, rest: 'grabber', zeroWord: 'Closed', label: 'position', commit: 'release', value: { type: 'choose', cases: [{ when: known, then: position }, { when: is('closed'), then: literal(0) }], otherwise: literal(100) }, action: { type: 'call-service', domain: 'cover', service: 'set_cover_position', target: { entity_id: literal(EXAMPLE) }, data: { type: 'object', fields: { position: { type: 'control' } } } }, enabledWhen: { condition: known, whenUnknown: 'disabled' } } } } },
});
