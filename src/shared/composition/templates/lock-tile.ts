import type { CompositionActionSlot } from '../schema';
import { stylePreset } from '../state-style-presets';
import { defineTemplate, entitySource, is, literal, SOURCE, symbol } from './parts';

const EXAMPLE = 'lock.example_door';
const confirm = (verb: string, destructive: boolean) => ({ type: 'confirm' as const, style: 'alert' as const, title: `${verb} Door?`, message: literal(`This ${verb.toLowerCase()}s the door.`), confirmLabel: verb, cancelLabel: 'Cancel' as const, destructive });
const call = (service: string, states: string[], value: string) => ({ type: 'call-service' as const, when: is(...states), domain: 'lock', service, target: { entity_id: literal(EXAMPLE) }, timeoutSeconds: 10, optimistic: [{ sourceId: SOURCE, value, revertAfterSeconds: 2, failsOnTimeout: false }] });
const action: CompositionActionSlot = { type: 'conditional', cases: [
  { when: is('locked'), then: { type: 'sequence', steps: [confirm('Unlock', true), call('unlock', ['locked'], 'unlocking')] } },
  { when: is('unlocked', 'open', 'jammed'), then: { type: 'sequence', steps: [confirm('Lock', false), call('lock', ['unlocked', 'open', 'jammed'], 'locking')] } },
], otherwise: { type: 'none' } };
export const lockTile = defineTemplate({
  id: 'tpl-lock-tile', category: 'security', name: 'Lock Tile', description: 'A lock tile that asks before locking or unlocking.', glyph: 'lock', accepts: ['lock'], quickAdd: ['lock'], styles: [stylePreset('lock')!],
  sample: { entityId: EXAMPLE, name: 'Front Door', states: ['locked', 'unlocked', 'jammed', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Lock', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/discs/0/action/cases/0/then/steps/1/target/entity_id/value' }, { node: 'tile', field: 'props/discs/0/action/cases/1/then/steps/1/target/entity_id/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Lock', fields: [{ node: 'tile', field: 'title' }] },
    { param: 'icon', kind: 'symbol', label: 'Icon', role: 'icon', initial: () => 'lock', fields: [{ node: 'tile', field: 'icon/name' }] },
  ],
  entry: { id: 'tpl-lock-tile', name: 'Lock Tile', sources: [entitySource(EXAMPLE)], node: { id: 'tile', title: 'Lock', type: 'state-tile', layout: { span: 1 }, icon: symbol('lock'), binding: { entityId: EXAMPLE, styleId: 'lock' }, props: { bodyDiscId: 'toggle', discs: [{ id: 'toggle', holdsProgress: true, namesTile: true, icon: { type: 'conditional', cases: [{ when: is('locked'), then: symbol('lock.fill') }, { when: is('jammed'), then: symbol('lock.trianglebadge.exclamationmark') }], otherwise: symbol('lock.open') }, label: { type: 'expr', value: { type: 'choose', cases: [{ when: is('locked'), then: literal('Unlock') }], otherwise: literal('Lock') } }, enabledWhen: { condition: { type: 'not', of: is('locking', 'unlocking', 'opening') }, whenUnknown: 'disabled' }, action }] } } },
});
