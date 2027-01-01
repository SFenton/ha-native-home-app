/**
 * `sh.tile-body@1`: a state tile whose body runs one of its buttons, whose button holds the in-progress look, and whose title follows the viewer.
 * Run with `npx tsx scripts/generate-tile-body-corpus.ts`.
 */
import { at, demoSources, lit, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';

const press: J = { type: 'call-service', domain: 'input_button', service: 'press', target: { entity_id: lit('input_button.demo_start') },
  optimistic: [{ sourceId: 'stage', value: 'Starting', revertAfterSeconds: 15, failsOnTimeout: true }] };
const disc = (rest: J = {}): J => ({ id: 'start', icon: symbolOf('play'), label: 'Start', action: press, ...rest });
const style: J = { id: 'stage-style', name: 'Demo stage', domain: 'input_text', rules: [
  { states: ['Starting'], class: 'in-progress', active: false }, { states: ['Running'], class: 'resting', active: true },
], fallback: { class: 'resting', active: false } };
const personalization: J = { residentId: 'demo-resident', ownTitle: 'Your Machine', otherTitle: 'Alex’s Machine' };
const tile = (props: J, rest: J = {}): J => node('stage-tile', 'state-tile', { icon: symbolOf('gearshape'), binding: { entityId: 'input_text.demo_stage', styleId: 'stage-style' }, props, ...rest });
const withStyle: TileCase['tweak'] = envelope => { envelope.document.stateStyles = { type: 'state-styles@1', styles: [style, ...envelope.document.stateStyles.styles] }; };
const cases: TileCase[] = [];
const accept = (name: string, note: string, components: J[], tweak = withStyle, needs = ['tile-body']) =>
  cases.push({ name: `tile-body-${name}`, note, components, needs, reject: false, tweak });
const reject = (name: string, note: string, components: J[], code: string, pointer: string, finish?: TileCase['finish']) =>
  cases.push({ name: `tile-body-${name}`, note, components, needs: ['tile-body'], reject: true, expect: { code, pointer }, tweak: withStyle, finish });

accept('runs-a-button', 'A tap on the tile runs the button it names.', [tile({ discs: [disc()], bodyDiscId: 'start' })]);
accept('holds-progress', 'A button keeps the arc while the state is in progress.', [tile({ discs: [disc({ holdsProgress: true })] })]);
accept('personalization', 'The title follows the viewer.', [tile({ personalization })]);
accept('all', 'The three together, with a second button beside.', [tile({ discs: [disc({ holdsProgress: true, namesTile: true }), disc({ id: 'other' })], bodyDiscId: 'start', personalization })]);
const running: J = { type: 'state', sourceId: 'stage', path: ['state'], in: ['Running'] };
accept('runs-an-action-by-rule', 'The button the body runs chooses its action by rule (`sh.action-rules@1`).',
  [tile({ discs: [disc({ action: { type: 'conditional', cases: [{ when: running, then: { ...press, target: { entity_id: lit('input_button.demo_stop') } } }], otherwise: press } })], bodyDiscId: 'start' })], withStyle, ['tile-body', 'action-rules']);
accept('on-component-template-node', 'A library body declares the capability even when unused.', [], envelope => {
  withStyle!(envelope);
  envelope.document.componentLibrary = [{ id: 'stage-template', name: 'Stage', node: tile({ discs: [disc()], bodyDiscId: 'start' }) }];
});
accept('absent-needs-no-capability', 'A tile with a button alone needs no new capability.', [tile({ discs: [disc()] })]);
reject('capability-missing', 'The manifest must declare the capability.', [tile({ discs: [disc()], bodyDiscId: 'start' })], 'capability_manifest_mismatch', '/capabilities', envelope => {
  envelope.capabilities = envelope.capabilities.filter((id: string) => id !== 'sh.tile-body@1');
});
reject('unknown-button', 'The body names a button of its own tile.', [tile({ discs: [disc()], bodyDiscId: 'stop' })], 'invalid_reference', at(0, '/props/bodyDiscId'));
reject('no-buttons', 'A tile with no button has none to run.', [tile({ bodyDiscId: 'start' })], 'invalid_reference', at(0, '/props/bodyDiscId'));
reject('with-a-destination', 'A tile opens something or runs a button, not both.', [tile({ discs: [disc()], bodyDiscId: 'start' }, { action: { type: 'present', modalId: 'modal-swatch', arguments: {}, ifPresented: 'reject' } })], 'invalid_combination', at(0, '/props/bodyDiscId'));
reject('holds-progress-not-a-boolean', 'Holding is yes or no.', [tile({ discs: [disc({ holdsProgress: 'yes' })] })], 'invalid_value', at(0, '/props/discs/0/holdsProgress'));
reject('personalization-missing-title', 'Both titles are required.', [tile({ personalization: { residentId: 'demo-resident', ownTitle: 'Your Machine' } })], 'missing_required', at(0, '/props/personalization/otherTitle'));
const projected = (props: J): J => node('stage-tile', 'state-tile', { icon: symbolOf('gearshape'), binding: { sourceId: 'bed', projection: 'tile-face@1' }, props });
reject('button-on-a-room-face', 'A projected face has no body button.', [projected({ bodyDiscId: 'start' })], 'unknown_field', at(0, '/props/bodyDiscId'));
reject('personalization-on-a-room-face', 'A projected face carries its own personalization.', [projected({ personalization })], 'unknown_field', at(0, '/props/personalization'));

writeFamily('tile-body', cases, { 'tile-body': 'sh.tile-body@1' }, [...demoSources, { id: 'stage', kind: 'ha-entity', entityId: lit('input_text.demo_stage') }, { id: 'bed', kind: 'model', model: 'bedroom-provider@1', inputs: { kind: 'bed-side', providerId: 'bed' } }]);
