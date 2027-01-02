/**
 * Writes the `grammar-*` cases of the shared publication corpus: accepted and rejected envelopes for the generic
 * grammar (call-service, bound controls, operands, predicates, visibleWhen, selectedWhen). Each case is the shared
 * first-slice fixture with its third page's body replaced, so the files stay small and readable.
 *
 *   tsx scripts/generate-grammar-corpus.ts            # rewrites contract/corpus/{accept,reject}/grammar-*.json and their index entries
 *
 * Accepted capability lists come from the Studio compiler; a rejected case records the Studio's first issue. Run
 * `scripts/app-corpus-check/run.sh` afterwards: the app's compiler must agree with every line.
 */
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';

type J = Record<string, any>;
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base: J = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const PAGE = 2;

// MARK: Builders
const lit = (value: unknown) => ({ type: 'literal', value });
const read = (sourceId: string, p: string[], as = 'string') => ({ type: 'read', from: { type: 'source', sourceId, path: p }, as, missing: 'unavailable' });
const isOn: J = { type: 'state', sourceId: 'guest-fan', path: ['state'], in: ['on'] };
const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const call = (service: string, extra: J = {}, domain = 'fan'): J =>
  ({ type: 'call-service', domain, service, target: { entity_id: lit('fan.demo_bath_fan') }, ...extra });
const node = (id: string, type: string, rest: J): J => ({ id, title: id, type, layout: { span: 1 }, ...rest });
const text = (id: string, extra: J = {}): J => node(id, 'text', { props: { value: lit('Timer'), style: 'body', unavailableText: 'None' }, ...extra });
const button = (action: J, id = 'go'): J => node(id, 'primary-button', { props: {}, action });
const control = (id: string, props: J, rest: J = {}): J => node(id, 'bound-control', { props: { unavailableText: 'Unavailable', ...props }, ...rest });
const section = (style: string, children: J[]): J => node('s', 'section', {
  props: { header: 'S', footer: '', style, density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children,
});
const toggle = (id: string, props: J = {}, rest: J = {}) => control(id, { kind: 'toggle', isOn, ...props }, { onAction: call('turn_on'), offAction: call('turn_off'), ...rest });
const fanSources: J[] = [
  { id: 'guest-fan', kind: 'ha-entity', entityId: lit('fan.demo_bath_fan') },
  { id: 'temp', kind: 'ha-entity', entityId: lit('sensor.demo_bath_temperature') },
];
const panel: J = { id: 'panel', type: 'choice', initial: 'a', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] };

interface Case { name: string; outcome: 'accept' | 'reject'; note: string; components: J[]; tweak?: (envelope: J) => void; localState?: J[]; fallback?: string[] }
const cases: Case[] = [];
const accept = (name: string, note: string, components: J[], more: Partial<Case> = {}) => cases.push({ name, outcome: 'accept', note, components, ...more });
const reject = (name: string, note: string, components: J[], more: Partial<Case> = {}) => cases.push({ name, outcome: 'reject', note, components, ...more });
const badCall = (edit: (value: J) => void) => { const value = call('turn_on'); edit(value); return [button(value)]; };
const dataCall = (operand: unknown) => [button({ type: 'call-service', domain: 'x', service: 'y', data: { type: 'object', fields: { v: operand } } })];
const when = (predicate: J, extra: J = {}) => [text('t', { visibleWhen: predicate, ...extra })];
const chain = (operand: J, wrap: (inner: J) => J, times: number) => { let value = operand; for (let i = 0; i < times; i++) value = wrap(value); return value; };
const add = (inner: J): J => ({ type: 'math', op: 'add', args: [inner, lit(1)] });

// MARK: Accepted
accept('grammar-call-service-button', 'A button calls any domain and service with a literal target and optimistic state.',
  [button(call('turn_on', { optimistic: [{ sourceId: 'guest-fan', value: 'on', revertAfterSeconds: 2, failsOnTimeout: false }] }))]);
accept('grammar-call-service-script-and-lock', 'Any script name and a lock service with an authored confirmation are accepted; the app keeps no allow list.',
  [button({ type: 'call-service', domain: 'script', service: 'goodnight_routine' }, 'script'),
    button({ type: 'call-service', domain: 'lock', service: 'unlock', target: { entity_id: lit('lock.demo_front_door') },
      confirmation: { type: 'additional', style: 'alert', title: 'Unlock?', confirmLabel: 'Unlock', cancelLabel: 'Cancel', destructive: true, exemptUserIds: ['u1'] } }, 'lock')]);
accept('grammar-call-service-operands', 'Call data and target built from every operand kind: read, viewer, format, map, math, list and object.',
  [button({
    type: 'call-service', domain: 'notify', service: 'mobile_app',
    target: { entity_id: read('guest-fan', ['state'], 'entity-id'), area_id: { type: 'list', items: [lit('demo_area')] } },
    data: { type: 'object', fields: {
      who: { type: 'viewer', field: 'userId' },
      message: { type: 'format', pattern: '{n} degrees at {s}', args: { n: read('temp', ['state'], 'number'), s: read('guest-fan', ['attributes', 'preset_mode']) }, formats: { n: { number: { maximumFractionDigits: 1 } } } },
      mode: { type: 'map', of: { type: 'viewer', field: 'isAdmin' }, cases: [{ equals: true, then: lit('admin') }], otherwise: lit('member') },
      level: { type: 'math', op: 'scale', args: [read('temp', ['state'], 'number'), lit(0), lit(100), lit(0), lit(1)] },
      extras: { type: 'object', fields: { tags: { type: 'list', items: [lit('a'), lit(2), lit(true)] }, raw: lit({ k: [1, 2] }) } },
    } },
  })]);
accept('grammar-bound-toggle-tile', 'A bound toggle on a glass tile with on and off calls.',
  [toggle('t', { surface: 'tile' }, { icon: symbol('fan') })]);
accept('grammar-bound-toggle-row-in-module-list', 'A bound toggle row is allowed in a module list; a bound control without a visibleWhen rule.',
  [section('module-list', [toggle('t')])]);
accept('grammar-bound-slider', 'A bound slider reads a number attribute and sends the control value.',
  [control('s', { kind: 'slider', value: read('guest-fan', ['attributes', 'percentage'], 'number') },
    { action: call('set_percentage', { data: { type: 'object', fields: { percentage: { type: 'control' } } } }) })]);
accept('grammar-bound-stepper', 'A bound stepper with a range, a value format and a clamped control value.',
  [control('st', { kind: 'stepper', value: read('temp', ['state'], 'number'), range: { min: 60, max: 80, step: 1 }, format: '{value} degrees' },
    { action: call('set_temperature', { data: { type: 'object', fields: { temperature: { type: 'math', op: 'clamp', args: [{ type: 'control' }, lit(60), lit(80)] } } } }, 'climate') })]);
accept('grammar-bound-choice', 'A bound choice: each option has its own selectedWhen predicate and call.',
  [control('c', { kind: 'choice', options: ['low', 'high'].map(id => ({ id, label: id, selectedWhen: { type: 'state', sourceId: 'guest-fan', path: ['attributes', 'preset_mode'], in: [id] }, action: call(`set_${id}`) })) })]);
const optionChoice = (id: string, sourceId: string, entityId: string, options: string[], rest: J = {}) => control(id, { kind: 'choice', options: options.map(option => ({
  id: option.toLowerCase(), label: option, selectedWhen: { type: 'state', sourceId, path: ['state'], in: [option] },
  action: call('select_option', { target: { entity_id: lit(entityId) }, data: { type: 'object', fields: { option: lit(option) } } }, 'select'),
})) }, rest);
accept('grammar-bound-choice-visible-when', 'Choices for one device: a mode select, and per mode a second select or a fan speed shown by visibleWhen.', [
  optionChoice('mode', 'demo-mode', 'select.demo_mode', ['Manual', 'Auto']),
  optionChoice('program', 'demo-program', 'select.demo_program', ['Default', 'Quiet'], { visibleWhen: { type: 'state', sourceId: 'demo-mode', path: ['state'], in: ['Auto'] }, whenUnknown: 'hide' }),
  control('speed', { kind: 'choice', options: [['off', 0], ['low', 33], ['high', 100]].map(([id, percentage]) => ({
    id, label: id, selectedWhen: { type: 'state', sourceId: 'guest-fan', path: ['attributes', 'percentage'], in: [String(percentage)] },
    action: call('set_percentage', { data: { type: 'object', fields: { percentage: lit(percentage) } } }),
  })) }, { visibleWhen: { type: 'state', sourceId: 'demo-mode', path: ['state'], in: ['Manual'] }, whenUnknown: 'hide' }),
], { tweak: envelope => {
  envelope.document.dataSources.push(
    { id: 'demo-mode', kind: 'ha-entity', entityId: lit('select.demo_mode') }, { id: 'demo-program', kind: 'ha-entity', entityId: lit('select.demo_program') });
} });
accept('grammar-state-tile-reading-with-unit', 'A sensor tile whose subtitle cuts the state to one decimal place and adds the sensor\'s own unit, and says Unknown or Unavailable instead of a number.',
  [node('reading', 'state-tile', { icon: symbol('thermometer.medium'), binding: { entityId: 'sensor.demo_bath_temperature', styleId: 'sensor-reading' }, props: { glyphPlacement: 'leading', subtitle: { type: 'expr', value: {
    type: 'map', of: { type: 'raw-state', sourceId: 'temp' }, cases: [{ equals: 'unknown', then: lit('Unknown') }, { equals: 'unavailable', then: lit('Unavailable') }],
    otherwise: { type: 'format', pattern: '{n}{unit}', args: { n: { type: 'math', op: 'truncate', args: [read('temp', ['state'], 'number'), lit(1)] }, unit: read('temp', ['attributes', 'unit_of_measurement']) },
      formats: { n: { number: { maximumFractionDigits: 1, minimumFractionDigits: 1 } } } },
  } } } })], { tweak: envelope => {
    envelope.document.stateStyles = { type: 'state-styles@1', styles: [{ id: 'sensor-reading', name: 'Sensor Reading', domain: 'sensor',
      rules: [{ states: ['unavailable', 'unknown'], active: false, class: 'unknown', icon: 'thermometer.medium' }], fallback: { active: false, class: 'resting', icon: 'thermometer.medium' } }] };
  } });
accept('grammar-bound-button', 'A bound button with a confirmation and no control value.',
  [control('b', { kind: 'button' }, { action: call('toggle', { confirmation: { type: 'additional', style: 'dialog', title: 'Toggle the fan?', confirmLabel: 'Toggle', cancelLabel: 'Cancel', destructive: false } }) })]);
accept('grammar-visible-when-node', 'A node shown by a combined predicate (state, viewer, viewer-person, numeric, not) with an explicit unknown policy.',
  when({ type: 'all', of: [isOn, { type: 'viewer', isAdmin: true, userIds: ['u1'] }, { type: 'not', of: { type: 'viewer-person', in: ['away'] } },
    { type: 'numeric', sourceId: 'temp', path: ['state'], above: lit(70), below: read('temp', ['attributes', 'max'], 'number') }] }, { whenUnknown: 'hide' }));
accept('grammar-visible-when-default-unknown', 'A rule with no whenUnknown keeps the node as it was (the default) and uses any/state only.',
  when({ type: 'any', of: [isOn, { type: 'state', sourceId: 'temp', path: ['state'], in: ['1', '2'] }] }));
accept('grammar-visible-when-in-grid-and-plain-section', 'A rule hides a child in place in a tile grid and in a plain section.',
  [node('g', 'tile-grid', { props: { minimum: 'tile@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: false, shortRow: 'share', fold: 'page' },
    children: [text('g1', { visibleWhen: { type: 'viewer', isAdmin: true } })] }),
  section('plain', [text('s1', { visibleWhen: { type: 'viewer', isAdmin: false } })])]);
accept('grammar-visible-when-tab', 'A navigation tab hidden by a rule.', [], { tweak: envelope => {
  Object.assign(envelope.document.navigation.tabs[1], { visibleWhen: { type: 'viewer', isAdmin: true }, whenUnknown: 'show' });
} });
accept('grammar-selected-when-local-tabs', 'Local tabs choose their panel from entity state (selectedWhen, first match).',
  [node('tabs', 'local-tabs', { props: { stateId: 'panel', transition: 'canonical-swap@1', automatic: [{ tabId: 'b', selectedWhen: isOn }] },
    tabs: [{ id: 'a', label: 'A', children: [] }, { id: 'b', label: 'B', children: [] }] })], { localState: [panel] });

// MARK: Rejected: call-service
const at = '/document/pages/2/components/0';
reject('grammar-call-domain-uppercase', 'A domain must match ^[a-z][a-z0-9_]{0,63}$.', badCall(c => { c.domain = 'Fan'; }));
reject('grammar-call-service-with-space', 'A service must match ^[a-z][a-z0-9_]{0,63}$.', badCall(c => { c.service = 'turn on'; }));
reject('grammar-call-target-unknown-key', 'A target key must be entity_id, device_id, area_id, floor_id or label_id.', badCall(c => { c.target = { entityid: lit('fan.demo_bath_fan') }; }));
reject('grammar-call-target-literal-not-text', 'A literal target must be text or a list of text.', badCall(c => { c.target = { entity_id: lit(3) }; }));
reject('grammar-call-target-key-also-in-data', 'A target key cannot also be a data field.', badCall(c => { c.data = { type: 'object', fields: { entity_id: lit('x') } }; }));
reject('grammar-call-optimistic-unknown-source', 'An optimistic value names a declared source.', badCall(c => { c.optimistic = [{ sourceId: 'nope', value: 'on', revertAfterSeconds: 2, failsOnTimeout: false }]; }));
reject('grammar-call-optimistic-not-ha-entity', 'An optimistic value needs an ha-entity source, not a model source.', badCall(c => { c.optimistic = [{ sourceId: 'source-power', value: 'on', revertAfterSeconds: 2, failsOnTimeout: false }]; }));
reject('grammar-call-control-outside-bound-control', 'The control value exists only on a bound control\'s own call.', badCall(c => { c.data = { type: 'object', fields: { v: { type: 'control' } } }; }));
reject('grammar-call-unknown-field', 'A call carries no fields beyond the grammar.', badCall(c => { c.extra = 1; }));
reject('grammar-operand-read-unknown-source', 'A read names a declared source.', dataCall(read('ghost', ['state'])));
reject('grammar-operand-read-path-not-state-or-attributes', 'An ha-entity read path is ["state"] or ["attributes", ...].', dataCall(read('guest-fan', ['brightness'])));
reject('grammar-operand-read-path-proto', 'A path segment cannot be a prototype name.', dataCall(read('guest-fan', ['__proto__'])));
reject('grammar-operand-read-state-as-boolean', 'The state is text, so it cannot be read as a boolean.', dataCall(read('guest-fan', ['state'], 'boolean')));
reject('grammar-operand-depth-over-eight', 'Expressions nest at most eight levels.', dataCall(chain(lit(1), add, 8)));
reject('grammar-operand-list-over-64', 'A list holds at most 64 items.', dataCall({ type: 'list', items: Array.from({ length: 65 }, () => lit(1)) }));
reject('grammar-operand-literal-text-over-2000', 'A literal text is at most 2,000 characters.', dataCall(lit('x'.repeat(2001))));
reject('grammar-operand-math-arity', 'divide takes exactly two arguments.', dataCall({ type: 'math', op: 'divide', args: [lit(1)] }));
reject('grammar-operand-format-missing-argument', 'Every {hole} of a format pattern needs an argument.', dataCall({ type: 'format', pattern: '{a} {b}', args: { a: lit(1) } }));
reject('grammar-operand-template', 'There is no template operand and no client-side Jinja.', dataCall({ type: 'template', value: "{{ states('x') }}" }));
reject('grammar-operand-viewer-field', 'A viewer fact is userId, isAdmin or personEntityId.', dataCall({ type: 'viewer', field: 'token' }));
reject('grammar-operand-literal-null', 'A literal cannot be null.', dataCall({ type: 'literal', value: null }));
// MARK: Rejected: predicates and visibility
reject('grammar-predicate-unknown-source', 'A predicate names a declared source.', when({ type: 'state', sourceId: 'nope', path: ['state'], in: ['on'] }));
reject('grammar-predicate-empty-in', 'A state predicate lists at least one state.', when({ type: 'state', sourceId: 'guest-fan', path: ['state'], in: [] }));
reject('grammar-predicate-numeric-without-bound', 'A numeric predicate needs above or below.', when({ type: 'numeric', sourceId: 'temp', path: ['state'] }));
reject('grammar-predicate-viewer-empty', 'A viewer predicate needs isAdmin or userIds.', when({ type: 'viewer' }));
reject('grammar-predicate-all-empty', 'all needs at least one predicate.', when({ type: 'all', of: [] }));
reject('grammar-predicate-time', 'There is no time predicate yet.', when({ type: 'time', after: '22:00' }));
reject('grammar-predicate-control-operand', 'A predicate operand cannot use the control value.', when({ type: 'numeric', sourceId: 'temp', path: ['state'], above: { type: 'control' } }));
reject('grammar-predicate-depth-over-eight', 'Predicates nest at most eight levels.', when(chain(isOn, inner => ({ type: 'not', of: inner }), 8)));
reject('grammar-when-unknown-without-rule', 'whenUnknown means nothing without a visibleWhen.', [text('t', { whenUnknown: 'show' })]);
reject('grammar-visible-when-in-module-list', 'A module list lets no child go: a visibleWhen on one of its rows is refused.',
  [section('module-list', [toggle('t', {}, { visibleWhen: { type: 'viewer', isAdmin: true } })])]);
accept('grammar-visible-when-in-carousel', 'A carousel allows a direct child visibility rule.',
  [node('p', 'carousel', { props: { sizing: { type: 'page' }, spacing: { type: 'token', name: 'm' }, snap: 'page' }, children: [text('t', { visibleWhen: { type: 'viewer', isAdmin: true } })] })]);
reject('grammar-visible-when-in-room-section', 'A room section lets no child go.',
  [node('r', 'room-section', { props: { arrangement: 'grid', leadJoinsAtRegularWidth: false }, children: [text('t', { visibleWhen: { type: 'viewer', isAdmin: true } })] })]);
reject('grammar-selected-when-unknown-tab', 'An automatic rule names one of the local tabs.',
  [node('tabs', 'local-tabs', { props: { stateId: 'panel', transition: 'canonical-swap@1', automatic: [{ tabId: 'zzz', selectedWhen: isOn }] },
    tabs: [{ id: 'a', label: 'A', children: [] }, { id: 'b', label: 'B', children: [] }] })], { localState: [panel] });
// MARK: Rejected: bound controls
reject('grammar-bound-toggle-missing-off-action', 'A bound toggle needs onAction and offAction.', [control('t', { kind: 'toggle', isOn }, { onAction: call('turn_on') })]);
reject('grammar-bound-toggle-extra-action', 'A toggle sends through onAction and offAction only.', [toggle('t', {}, { action: call('x') })]);
reject('grammar-bound-toggle-missing-is-on', 'A bound toggle reads isOn.', [control('t', { kind: 'toggle' }, { onAction: call('a'), offAction: call('b') })]);
reject('grammar-bound-button-with-surface', 'Only a toggle has a surface.', [control('b', { kind: 'button', surface: 'tile' }, { action: call('x') })]);
reject('grammar-bound-stepper-step-does-not-divide', 'A stepper\'s range must be reachable in whole steps.',
  [control('s', { kind: 'stepper', value: lit(1), range: { min: 0, max: 10, step: 3 } }, { action: call('x') })]);
reject('grammar-bound-stepper-format-without-hole', 'A stepper format carries a {value} hole.',
  [control('s', { kind: 'stepper', value: lit(1), range: { min: 0, max: 10, step: 1 }, format: 'no hole' }, { action: call('x') })]);
accept('grammar-bound-slider-with-range', 'A slider accepts an authored integer range.',
  [control('s', { kind: 'slider', value: lit(1), range: { min: 0, max: 100, step: 5 } }, { action: call('x') })]);
reject('grammar-bound-slider-invalid-range', 'A slider step must divide the range.',
  [control('s', { kind: 'slider', value: lit(1), range: { min: 0, max: 10, step: 3 } }, { action: call('x') })]);
reject('grammar-bound-button-control-value', 'A button has no control value.',
  [control('b', { kind: 'button' }, { action: call('x', { data: { type: 'object', fields: { v: { type: 'control' } } } }) })]);
reject('grammar-bound-button-in-module-list', 'Only a bound toggle row, stepper, slider or choice fits a module list.',
  [section('module-list', [control('b', { kind: 'button' }, { action: call('x') })])]);

const swipeBase = JSON.parse(readFileSync(path.join(root, 'accept/tile-swipe-light-minimal.json'), 'utf8')).document.pages[PAGE].components[0];
const dialBase = JSON.parse(readFileSync(path.join(root, 'accept/dialctl-one-stopper.json'), 'utf8')).document.pages[PAGE].components[0];
const dialTwo = JSON.parse(readFileSync(path.join(root, 'accept/dialctl-per-stopper-calls.json'), 'utf8')).document.pages[PAGE].components[0];
const swipe = (commit: unknown = 'release', extra: J = {}) => {
  const value = { ...swipeBase.props.swipe, value: lit(50), commit, ...extra };
  for (const key of Object.keys(value)) if (value[key] === undefined) delete value[key];
  return { ...structuredClone(swipeBase), props: { swipe: value } };
};
const dial = (commit: unknown = 'release', extra: J = {}, props: J = {}) => ({ ...structuredClone(dialBase), props: { ...dialBase.props, commit, ...props }, ...extra });
const slider = (commit: unknown = 'release', extra: J = {}, props: J = {}) => control('s', { kind: 'slider', value: lit(1), commit, ...props }, { action: call('set_percentage', { data: { type: 'object', fields: { percentage: { type: 'control' } } } }), ...extra });
const local = (stateId = 'level', value: J = { type: 'control' }) => ({ type: 'set-local', stateId, value });
const localState = [{ id: 'level', type: 'number', initial: 0, minimum: 0, maximum: 100, step: 1 }];
const live = { mode: 'live', intervalMs: 300 };
const settle = { mode: 'settle', quietMs: 800 };
accept('continuous-commit-swipe-live', 'A swipe sends live with a commit policy.', [swipe(live)]);
accept('continuous-commit-swipe-settle', 'A swipe waits for a pause before sending.', [swipe(settle)]);
accept('continuous-commit-swipe-events-local', 'A swipe without a primary call writes local state and emits release.', [swipe('release', { action: undefined, onDragChange: local(), onRelease: local() })], { localState });
accept('continuous-commit-dial-stoppers-live', 'A dial with independent stopper calls supports live sends.', [{ ...structuredClone(dialTwo), props: { ...dialTwo.props, commit: live } }]);
accept('continuous-commit-bound-slider-range-live', 'A bound slider accepts an authored range and live sends.', [slider(live, {}, { range: { min: 0, max: 100, step: 5 } })]);
accept('continuous-commit-events-conditional', 'Continuous actions accept a conditional leaf and an explicit none.', [swipe(live, { onDragChange: { type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: local() }], otherwise: { type: 'none' } }, onRelease: { type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: call('turn_on') }], otherwise: local() } })], { localState });
const badPolicies: [string, unknown][] = [['string', 'live'], ['number', 5], ['null', null], ['array', []], ['missing-mode', {}], ['mode-type', { mode: 5 }], ['mode-variant', { mode: 'turbo' }], ['missing-interval', { mode: 'live' }], ['low-interval', { mode: 'live', intervalMs: 50 }], ['decimal-interval', { mode: 'live', intervalMs: 150.5 }], ['low-decimal-interval', { mode: 'live', intervalMs: 50.5 }], ['zero-delta', { ...live, minDelta: 0 }], ['low-quiet', { mode: 'settle', quietMs: 50 }], ['extra', { ...live, extra: 1 }]];
for (const [name, policy] of badPolicies) reject(`continuous-commit-policy-${name}`, `A commit policy rejects malformed ${name}.`, [swipe(policy)]);
reject('continuous-commit-action-type', 'A bad top-level leaf type is an unknown variant.', [swipe(live, { onDragChange: { type: 'zzz' } })]);
reject('continuous-commit-action-then', 'A bad leaf inside a conditional is refused at the action slot.', [swipe(live, { onDragChange: { type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: { type: 'zzz' } }], otherwise: { type: 'none' } } })]);
reject('continuous-commit-action-value-type', 'A bad set-local value type is an unknown variant.', [swipe(live, { onDragChange: local('level', { type: 'zzz' }) })]);
reject('continuous-commit-action-empty-cases', 'A conditional needs at least one case.', [swipe(live, { onDragChange: { type: 'conditional', cases: [], otherwise: { type: 'none' } } })]);
reject('continuous-commit-release-drag-call', 'A service call while dragging requires live or settle sends.', [swipe('release', { onDragChange: call('turn_on') })]);
reject('continuous-commit-event-confirmation', 'A continuous event never asks first.', [swipe(live, { onRelease: call('turn_on', { confirmation: { type: 'additional', style: 'alert', title: 'Ask', confirmLabel: 'Yes', cancelLabel: 'Cancel', destructive: false } }) })]);
reject('continuous-commit-dial-detent', 'A dial does not accept detent pacing.', [dial({ ...live, every: 'detent' })]);
reject('continuous-commit-slider-detent', 'A slider does not accept detent pacing.', [slider({ ...live, every: 'detent' })]);
reject('continuous-commit-min-delta', 'Minimum change must be at least the range step.', [swipe({ ...live, minDelta: 0.5 })]);
reject('continuous-commit-local-reference', 'Set local must name a declared state.', [swipe(live, { onDragChange: local('missing') })]);
reject('continuous-commit-local-type', 'A control value can only write a number field.', [swipe(live, { onDragChange: local('text') })], { localState: [{ id: 'text', type: 'string', initial: '', maxLength: 20 }] });
reject('continuous-commit-local-bounds', 'A control cannot write beyond a local number field.', [swipe(live, { onDragChange: local() })], { localState: [{ ...localState[0], maximum: 50 }] });
reject('continuous-commit-dial-stopper-required', 'A dial set-local control must name a stopper.', [dial(live, { onDragChange: local() })], { localState });
reject('continuous-commit-dial-stopper-unknown', 'A dial stopper must exist.', [dial(live, { onDragChange: local('level', { type: 'control', stopper: 'missing' }) })], { localState });
reject('continuous-commit-swipe-stopper', 'A swipe set-local control cannot name a stopper.', [swipe(live, { onDragChange: local('level', { type: 'control', stopper: 'target' }) })], { localState });
reject('continuous-commit-missing-action', 'A swipe needs an action or an event.', [swipe('release', { action: undefined })]);
reject('continuous-commit-projected-tile', 'A projected tile cannot use live commit.', [{ ...swipe(live), binding: { projection: 'tile-face@1', sourceId: 'source-power' } }]);
reject('continuous-commit-primary-confirmation', 'A primary live call cannot ask first.', [slider(live, { action: call('set_percentage', { confirmation: { type: 'additional', style: 'alert', title: 'Ask', confirmLabel: 'Yes', cancelLabel: 'Cancel', destructive: false }, data: { type: 'object', fields: { percentage: { type: 'control' } } } }) })]);

// MARK: Writing
function envelope(item: Case, capabilities?: string[]): J {
  const value = structuredClone(base);
  const document = value.document;
  document.pages[PAGE].components = item.components;
  document.dataSources.push(...fanSources);
  if (item.localState) document.localState = item.localState;
  item.tweak?.(value);
  if (capabilities) value.capabilities = capabilities;
  return value;
}
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8')) as { cases: J[] };
const previous = new Map(index.cases.map(entry => [entry.file, entry]));
index.cases = index.cases.filter(entry => !String(entry.file).includes('/continuous-commit-') && entry.file !== 'reject/grammar-bound-slider-with-range.json');
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) if (name.startsWith('continuous-commit-') || name === 'grammar-bound-slider-with-range.json' || name === 'grammar-bound-slider-invalid-range.json') unlinkSync(path.join(root, folder, name));
for (const item of cases) {
  const file = `${item.outcome}/${item.name}.json`;
  const draft = envelope(item);
  let issue: J | undefined;
  if (item.outcome === 'accept') {
    const gate = base.capabilities.includes('sh.tile-ink-default@1');
    draft.capabilities = compileCompositionDocument(draft.document, { tileInkDefault: gate }).capabilities;
  }
  else {
    try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft))); throw new Error(`${item.name} was accepted`); }
    catch (error) {
      if (!(error instanceof CompositionValidationError)) throw error;
      const [first] = error.issues;
      issue = { code: first.code, pointer: first.pointer, ...(first.capability ? { capability: first.capability } : {}) };
    }
  }
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  const entry = { file, outcome: item.outcome, note: item.note, ...(issue ? { issue } : {}) };
  const at = index.cases.findIndex(item => item.file === file);
  if (at >= 0) index.cases[at] = entry; else index.cases.push(entry);
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${cases.length} cases (${cases.filter(item => item.outcome === 'accept').length} accept)`);
void at;
