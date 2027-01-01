/**
 * `sh.tile-ground@1`: off/disabled grounds on state tiles, including component library bodies.
 * Run with `npx tsx scripts/generate-tile-ground-corpus.ts`.
 */
import { at, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';

const solid = (red = 58, green = 58, blue = 60): J => ({ type: 'solid-rgb', red, green, blue });
const pair = (light = solid(255, 255, 255), dark = solid()): J => ({ type: 'solid-appearance', light, dark });
const bound = (): J => ({ type: 'bound-color', value: { type: 'read', from: { type: 'source', sourceId: 'source-entity', path: ['state'] }, as: 'string', missing: 'unavailable' }, fallback: solid() });
const tile = (rest: J = {}): J => node('ground', 'state-tile', { icon: symbolOf('lightbulb'), binding: { entityId: 'light.demo_lamp', styleId: 'demo-light' }, props: {}, ...rest });
const cases: TileCase[] = [];
const accept = (name: string, note: string, components: J[], tweak?: TileCase['tweak']) =>
  cases.push({ name: `tile-ground-${name}`, note, components, needs: ['tile-ground'], reject: false, tweak });
const reject = (name: string, note: string, components: J[], code: string, pointer: string, finish?: TileCase['finish']) =>
  cases.push({ name: `tile-ground-${name}`, note, components, needs: ['tile-ground'], reject: true, expect: { code, pointer }, finish });

accept('off-fill', 'An exact off ground; it is also the disabled fallback.', [tile({ offFill: solid() })]);
accept('off-fill-pair', 'An off ground can differ in light and dark appearance.', [tile({ offFill: pair() })]);
accept('disabled-fill', 'A disabled ground is independent of the off ground.', [tile({ disabledFill: solid() })]);
accept('both', 'An off ground and a separate disabled ground.', [tile({ offFill: pair(), disabledFill: solid(122, 63, 176) })]);
accept('on-component-template-node', 'A library body declares the capability even when unused.', [], envelope => {
  envelope.document.componentLibrary = [{ id: 'ground-template', name: 'Ground', node: tile({ offFill: solid() }) }];
  envelope.document.stateStyles = { type: 'state-styles@1', styles: [...envelope.document.stateStyles.styles, { id: 'demo-light', name: 'Demo light', domain: 'light', rules: [{ states: ['on'], class: 'resting', active: true }, { states: ['off'], class: 'resting', active: false }], fallback: { class: 'unknown', active: false } }] };
});
accept('bound-color', 'A ground can follow the color an entity holds as text.', [tile({ offFill: bound() })]);
accept('conditional', 'A ground can follow a rule.', [tile({ disabledFill: { type: 'conditional', cases: [{ when: { type: 'state', sourceId: 'source-entity', path: ['state'], in: ['on'] }, then: pair() }], otherwise: solid() } })]);
accept('absent-needs-no-capability', 'No authored ground needs no new capability.', [tile()]);
reject('capability-missing', 'The manifest must declare the ground capability.', [tile({ offFill: solid() })], 'capability_manifest_mismatch', '/capabilities', envelope => {
  envelope.capabilities = envelope.capabilities.filter((id: string) => id !== 'sh.tile-ground@1');
});
reject('standard', 'A standard fill is not an exact solid ground.', [tile({ offFill: { type: 'standard' } })], 'unknown_variant', at(0, '/offFill/type'));
reject('bound-color-standard-fallback', 'A bound ground falls back to an exact color.', [tile({ disabledFill: { ...bound(), fallback: { type: 'standard' } } })], 'unknown_variant', at(0, '/disabledFill/fallback/type'));
reject('rgba', 'RGBA is not an exact solid ground.', [tile({ offFill: { type: 'rgba', red: 1, green: 2, blue: 3, alpha: .5 } })], 'unknown_variant', at(0, '/offFill/type'));
reject('hex-string', 'A hex string is not an exact solid ground.', [tile({ offFill: '#3A3A3C' })], 'invalid_value', at(0, '/offFill'));
reject('over-255', 'Channels are bounded at 255.', [tile({ disabledFill: solid(1, 256, 3) })], 'limit_exceeded', at(0, '/disabledFill/green'));
reject('missing-blue', 'The blue channel is required.', [tile({ offFill: { type: 'solid-rgb', red: 1, green: 2 } })], 'missing_required', at(0, '/offFill/blue'));
reject('pair-extra-field', 'A pair rejects extra fields.', [tile({ offFill: { ...pair(), alpha: .5 } })], 'unknown_field', at(0, '/offFill/alpha'));
reject('on-a-room-face', 'A standalone room card rejects a generic ground.', [node('ground', 'room-card', { icon: symbolOf('lightbulb'), binding: { sourceId: 'room', projection: 'room-state@1' }, props: { kind: 'light', showState: false, subtitleSourceIds: [], activeStates: [], disabledStates: [], stateLabels: [] }, offFill: solid() })], 'unknown_field', at(0, '/offFill'));

writeFamily('tile-ground', cases, { 'tile-ground': 'sh.tile-ground@1' }, [
  { id: 'light-main', kind: 'model', model: 'home-status@1', inputs: { projection: 'lights', format: 'summary', entityIds: [{ type: 'literal', value: 'light.demo_lamp' }] }, labels: { idle: 'Off', active: 'On', countSuffix: '', loading: 'Loading', unavailable: 'Unavailable', empty: 'Empty', hidden: 'Hidden' } },
  { id: 'room', kind: 'model', model: 'home-status@1', labels: { idle: 'All Off', active: 'On', countSuffix: ' On', loading: 'Loading', unavailable: 'Unavailable', empty: 'None', hidden: 'Hidden' }, inputs: { projection: 'lights', format: 'room', entityIds: [{ type: 'literal', value: 'light.demo_lamp' }] } },
]);
