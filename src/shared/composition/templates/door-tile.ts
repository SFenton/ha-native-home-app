import type { CompositionActionSlot } from '../schema';
import { doorStyle } from '../state-style-presets';
import { defineTemplate, entitySource, is, literal, SOURCE, symbol } from './parts';

const NAME = 'Garage Door Tile', EXAMPLE = 'cover.example_garage';
const confirm = (verb: string, destructive: boolean) => ({ type: 'confirm' as const, style: 'alert' as const, title: `${verb} Door?`, message: literal(`This ${verb.toLowerCase()}s the door.`), confirmLabel: verb, cancelLabel: 'Cancel' as const, destructive });
const call = (service: string, states?: string[], value?: string) => ({ type: 'call-service' as const, ...(states ? { when: is(...states) } : {}), domain: 'cover', service, target: { entity_id: literal(EXAMPLE) }, timeoutSeconds: 10, ...(value ? { optimistic: [{ sourceId: SOURCE, value, revertAfterSeconds: 45, failsOnTimeout: true }] } : {}) });
const action: CompositionActionSlot = { type: 'conditional', cases: [
  { when: is('closed'), then: { type: 'sequence', steps: [confirm('Open', true), call('open_cover', ['closed'], 'opening')] } },
  { when: is('open'), then: { type: 'sequence', steps: [confirm('Close', false), call('close_cover', ['open'], 'closing')] } },
  { when: is('opening', 'closing'), then: call('stop_cover') },
], otherwise: { type: 'none' } };
export const doorTile = defineTemplate({
  id: 'tpl-door-tile', category: 'openings', name: NAME, description: 'An overhead door tile that asks before opening or closing and stops immediately while moving.', glyph: 'door-closed', accepts: ['cover'], quickAdd: ['cover'], quickAddClasses: ['garage', 'gate', 'door'], styles: [doorStyle],
  sample: { entityId: EXAMPLE, name: 'Garage', states: ['closed', 'open', 'opening', 'closing', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Door', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/discs/0/action/cases/0/then/steps/1/target/entity_id/value' }, { node: 'tile', field: 'props/discs/0/action/cases/1/then/steps/1/target/entity_id/value' }, { node: 'tile', field: 'props/discs/0/action/cases/2/then/target/entity_id/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Door', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: () => 'door.garage.closed', fields: [{ node: 'tile', field: 'icon/name' }] },
  ],
  entry: { id: 'tpl-door-tile', name: NAME, sources: [entitySource(EXAMPLE)], node: { id: 'tile', title: 'Door', type: 'state-tile', layout: { span: 1 }, icon: symbol('door.garage.closed'), binding: { entityId: EXAMPLE, styleId: doorStyle.id }, props: { bodyDiscId: 'toggle', discs: [{ id: 'toggle', holdsProgress: false, namesTile: true, icon: { type: 'conditional', cases: [{ when: is('closed'), then: symbol('door.garage.closed') }, { when: is('opening', 'closing'), then: symbol('stop.fill') }], otherwise: symbol('door.garage.open') }, label: { type: 'expr', value: { type: 'choose', cases: [{ when: is('closed'), then: literal('Open') }, { when: is('open'), then: literal('Close') }, { when: is('opening', 'closing'), then: literal('Stop') }], otherwise: literal('Door') } }, action }] } } },
});
