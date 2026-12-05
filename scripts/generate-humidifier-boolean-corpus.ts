/**
 * Captures the signed-audit shared corpus for the pending `sh.bound-humidifier-boolean@1` projection.
 * Run with `npx tsx scripts/generate-humidifier-boolean-corpus.ts`.
 */
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { HUMIDIFIER_BOOLEAN_CAPABILITY, type HumidifierBooleanCommand } from '../src/shared/composition/humidifier-boolean';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

type J = Record<string, any>;
type Case = {
  name: string; note: string; node: J; reject?: { code: string; pointer: string }; tweak?: (document: J) => void;
};
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const PAGE = 2;
const T = '/document/pages/2/components/0';
const symbol = { type: 'sf-symbol', name: 'humidifier', rendering: 'canonical', unavailable: 'fallback' };
const source = {
  id: 'humidifier-source', kind: 'model', model: 'humidifier@1',
  inputs: {
    id: 'humidifier-demo', title: 'Humidifier', applyProfileScriptService: 'demo_apply', setLevelScriptService: 'demo_set',
    scheduleId: 'demo_schedule', scheduleEntityId: 'schedule.demo_schedule', scheduleEnabledEntityId: 'input_boolean.demo_enabled',
    currentHumidityEntityId: 'sensor.demo_humidity', currentTemperatureEntityId: 'sensor.demo_temperature',
    displayEntityId: 'switch.demo_display', humidifyingEntityId: 'binary_sensor.demo_humidifying',
    mistLevelEntityId: 'number.demo_mist', modeEntityId: 'select.demo_mode', powerEntityId: 'switch.demo_power',
    tankRemovedEntityId: 'binary_sensor.demo_tank', targetHumidityEntityId: 'number.demo_target',
    timerMinutesEntityId: 'number.demo_timer_minutes', timerRemainingEntityId: 'sensor.demo_timer_remaining',
    vacationModeEntityId: 'input_boolean.demo_vacation', warmLevelEntityId: 'number.demo_warm',
    waterLowEntityId: 'binary_sensor.demo_water',
  },
};
const copy = () => ({
  loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond",
  tankFault: 'Reinsert the water tank to restore controls.',
  waterFault: 'Refill the tank to restore output controls.',
});
const control = (command: HumidifierBooleanCommand, capsule = false): J => ({
  id: `humidifier-${command}`, title: command === 'power' ? 'Power' : command === 'display' ? 'Display' : 'Scheduling',
  type: 'bound-control', layout: { span: 1 },
  ...(capsule ? {} : { icon: structuredClone(symbol) }),
  binding: { projection: 'humidifier-boolean@1', sourceId: source.id, command },
  props: {
    kind: 'toggle', labels: { ...copy(), ...(capsule ? { on: 'Turn On', off: 'Turn Off' } : {}) },
    ...(capsule ? { presentation: { type: 'capsule' } } : {}),
  },
});
const cases: Case[] = [];
const accept = (name: string, note: string, node: J) => cases.push({ name: `pending-${name}`, note, node });
const reject = (name: string, note: string, node: J, expect: Case['reject'], tweak?: Case['tweak']) =>
  cases.push({ name, note, node, reject: expect, tweak });
accept('humidifier-boolean-power-switch', 'A Humidifier Power switch takes state, gates and commands from its typed model.', control('power'));
accept('humidifier-boolean-power-capsule', 'A Humidifier Power capsule uses next-action copy and the canonical Power glyph.', control('power', true));
accept('humidifier-boolean-display', 'A Humidifier Display switch takes state and visibility gates from its typed model.', control('display'));
accept('humidifier-boolean-scheduling', 'A Humidifier Scheduling switch keeps the provider-owned master and activity readiness, and requires a newer reader.', control('scheduling'));
const shared = control('display');
shared.props.faultFeedback = 'shared';
delete shared.props.labels.tankFault;
delete shared.props.labels.waterFault;
accept('humidifier-boolean-shared-feedback', 'A Humidifier boolean atom may delegate both fault copies to a same-source shared notice.', shared);
const missingProjection = control('power');
delete missingProjection.binding.projection;
reject('humidifier-boolean-missing-projection', 'A projected tag never falls back to generic Toggle validation.', missingProjection,
  { code: 'missing_required', pointer: `${T}/binding/projection` });
const displayCapsule = control('display');
delete displayCapsule.icon;
displayCapsule.props.presentation = { type: 'capsule' };
reject('humidifier-boolean-display-capsule', 'Capsule presentation belongs only to Power.', displayCapsule,
  { code: 'invalid_combination', pointer: `${T}/props/presentation/type` });
const raw = control('display');
raw.onAction = { type: 'call-service', domain: 'switch', service: 'turn_on' };
reject('humidifier-boolean-raw-action', 'A typed toggle rejects raw service actions.', raw,
  { code: 'unknown_field', pointer: `${T}/onAction` });
const noIcon = control('display');
delete noIcon.icon;
reject('humidifier-boolean-switch-missing-icon', 'A switch row requires its authored symbol.', noIcon,
  { code: 'missing_required', pointer: `${T}/icon` });
const unusedCopy = control('power');
unusedCopy.props.labels.on = 'Turn On';
reject('humidifier-boolean-switch-on-copy', 'Next-action copy is consumed only by the Power capsule.', unusedCopy,
  { code: 'unknown_field', pointer: `${T}/props/labels/on` });
const wrongSource = control('power');
reject('humidifier-boolean-wrong-source', 'The source is exactly a Humidifier model, not another model kind.', wrongSource,
  { code: 'binding_type', pointer: `${T}/binding/sourceId` }, document => {
    document.dataSources = document.dataSources.map((item: J) => item.id === source.id
      ? { id: source.id, kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } }
      : item);
  });

const shipped = shippedCapabilities(root);
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8')) as { cases: J[] };
const own = (file: string) => /^(accept|reject)\/(?:pending-)?humidifier-boolean-/.test(file);
index.cases = index.cases.filter(entry => !own(String(entry.file)));
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) {
  if (own(`${folder}/${name}`)) unlinkSync(path.join(root, folder, name));
}
const problems: string[] = [];
for (const item of cases) {
  const draft = structuredClone(base);
  draft.document.pages[PAGE].components = [structuredClone(item.node)];
  draft.document.dataSources.push(structuredClone(source));
  item.tweak?.(draft.document);
  const bytes = () => new TextEncoder().encode(JSON.stringify(draft));
  let studioIssue: J | undefined;
  let compiled = true;
  try { draft.capabilities = compileCompositionDocument(draft.document).capabilities; }
  catch {
    compiled = false;
    draft.capabilities = [...new Set([
      ...draft.capabilities,
      'sh.bound-control@1', 'sh.bindings@1', 'sh.humidifier@1', HUMIDIFIER_BOOLEAN_CAPABILITY,
    ])].sort();
  }
  try { decodeCompositionPublication(bytes()); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [first] = error.issues;
    studioIssue = { code: first.code, pointer: first.pointer, ...(first.capability ? { capability: first.capability } : {}) };
  }
  if (item.reject) {
    if (!studioIssue) problems.push(`${item.name} was accepted`);
    else if (studioIssue.code !== item.reject.code || studioIssue.pointer !== item.reject.pointer)
      problems.push(`${item.name}: expected ${JSON.stringify(item.reject)}, Studio gave ${JSON.stringify(studioIssue)}`);
  } else if (studioIssue || !compiled) {
    problems.push(`${item.name} did not decode: ${JSON.stringify(studioIssue)}`);
  }
  const { file, entry } = placeCase(item.name, item.note, item.reject ? 'reject' : 'accept', shippedIssue(shipped, draft.capabilities), studioIssue);
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  index.cases.push(entry);
}
if (problems.length) throw new Error(problems.join('\n'));
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${cases.length} Humidifier boolean publication cases`);
