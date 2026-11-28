/**
 * Captures the pending `sh.status-pill-humidifier-info@1` closed projection.
 * Run with `npx tsx scripts/generate-humidifier-info-corpus.ts`.
 */
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  HUMIDIFIER_INFO_PROJECTION, STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY, humidifierInfoFields,
  type HumidifierInfoField,
} from '../src/shared/composition/humidifier-info';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

type J = Record<string, any>;
type Case = {
  name: string;
  note: string;
  nodes: J[];
  reject?: { code: string; pointer: string };
  tweak?: (document: J) => void;
};
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const PAGE = 2;
const T = '/document/pages/2/components/0';
const symbol = (name = 'humidifier') => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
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
const infoNode = (info: HumidifierInfoField, row?: { id: string; title: string; icon: string }, shared = false): J => ({
  id: row?.id ?? `humidifier-info-${info}`,
  title: row?.title ?? info.replace(/\b\w/g, letter => letter.toUpperCase()),
  type: 'status-pill', layout: { span: 1 }, icon: symbol(row?.icon),
  binding: { projection: HUMIDIFIER_INFO_PROJECTION, sourceId: source.id, info },
  props: {
    labels: {
      loading: 'Loading', unavailable: 'Unavailable',
      ...(shared ? {} : { tankFault: 'Reinsert the water tank.', waterFault: 'Refill the tank.' }),
    },
    ...(shared ? { faultFeedback: 'shared' } : {}),
  },
});
const generic = (): J => ({
  id: 'generic-status', title: 'Status', type: 'status-pill', layout: { span: 1 }, icon: symbol('checkmark'),
  props: {
    value: { type: 'literal', value: 'Ready' }, detail: { type: 'literal', value: 'Now' },
    tone: 'neutral', unavailableText: 'Unavailable',
  },
});
const cases: Case[] = [];
const accept = (name: string, note: string, nodes: J[]) => cases.push({ name: `pending-${name}`, note, nodes });
const reject = (name: string, note: string, node: J, expect: Case['reject'], tweak?: Case['tweak']) =>
  cases.push({ name, note, nodes: [node], reject: expect, tweak });

for (const info of humidifierInfoFields) {
  accept(`humidifier-info-${info}`, `A generic Status Pill reads the exact ${info} field from one retained Humidifier model.`, [infoNode(info)]);
}
const r14: { id: string; title: string; icon: string; info: HumidifierInfoField }[] = [
  { id: 'humidifier-bedroom-1-current-humidity', title: 'Humidity', icon: 'humidity', info: 'humidity' },
  { id: 'humidifier-bedroom-1-current-temperature', title: 'Temperature', icon: 'thermometer', info: 'temperature' },
  { id: 'humidifier-bedroom-1-info-output', title: 'Output', icon: 'humidifier', info: 'output' },
  { id: 'humidifier-bedroom-1-info-water', title: 'Water', icon: 'drop', info: 'water' },
  { id: 'humidifier-bedroom-1-info-tank', title: 'Tank', icon: 'drop', info: 'tank' },
  { id: 'humidifier-bedroom-1-info-mode', title: 'Mode', icon: 'fan', info: 'mode' },
  { id: 'humidifier-bedroom-1-info-display', title: 'Display', icon: 'display', info: 'display' },
  { id: 'humidifier-bedroom-1-info-warm', title: 'Warm', icon: 'flame', info: 'warm' },
  { id: 'humidifier-bedroom-1-info-humidity', title: 'Humidity', icon: 'humidity', info: 'humidity' },
  { id: 'humidifier-bedroom-1-info-temperature', title: 'Temperature', icon: 'thermometer', info: 'temperature' },
  { id: 'humidifier-bedroom-1-info-mist', title: 'Mist', icon: 'humidifier', info: 'mist' },
  { id: 'humidifier-bedroom-1-info-timer', title: 'Timer', icon: 'timer', info: 'timer' },
];
accept('humidifier-info-r14', 'The r14-shaped twelve-row Humidifier Info set preserves both duplicate hero readouts, order, identity and shared-fault mode.', r14.map(row => infoNode(row.info, row, true)));

const missingSourceId = infoNode('output');
delete missingSourceId.binding.sourceId;
reject('humidifier-info-missing-source-id', 'A projected Status Pill requires its typed source id.', missingSourceId,
  { code: 'missing_required', pointer: `${T}/binding/sourceId` });
const missingProjection = infoNode('output');
delete missingProjection.binding.projection;
reject('humidifier-info-missing-projection', 'A projected Status Pill requires the closed projection tag.', missingProjection,
  { code: 'missing_required', pointer: `${T}/binding/projection` });
const missingInfo = infoNode('output');
delete missingInfo.binding.info;
reject('humidifier-info-missing-info', 'A projected Status Pill requires one exact Info field.', missingInfo,
  { code: 'missing_required', pointer: `${T}/binding/info` });
const missingBinding = infoNode('output');
delete missingBinding.binding;
reject('humidifier-info-missing-binding', 'Projected labels never resume the unbound generic Status Pill grammar.', missingBinding,
  { code: 'missing_required', pointer: `${T}/binding` });
const missingIcon = infoNode('output');
delete missingIcon.icon;
reject('humidifier-info-missing-icon', 'The device-cell projection keeps a required authored icon.', missingIcon,
  { code: 'missing_required', pointer: `${T}/icon` });
reject('humidifier-info-missing-source', 'A projected Status Pill requires the named source to exist.', infoNode('output'),
  { code: 'invalid_reference', pointer: `${T}/binding/sourceId` }, document => {
    document.dataSources = document.dataSources.filter((item: J) => item.id !== source.id);
  });
reject('humidifier-info-wrong-source-kind', 'A projected Status Pill accepts a model source, never a direct entity binding.', infoNode('output'),
  { code: 'binding_type', pointer: `${T}/binding/sourceId` }, document => {
    document.dataSources = document.dataSources.map((item: J) => item.id === source.id
      ? { id: source.id, kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } }
      : item);
  });
reject('humidifier-info-wrong-source-model', 'A projected Status Pill accepts only model humidifier@1, not another room-device model.', infoNode('output'),
  { code: 'binding_type', pointer: `${T}/binding/sourceId` }, document => {
    document.dataSources = document.dataSources.map((item: J) => item.id === source.id ? {
      id: source.id, kind: 'model', model: 'air-purifier@1',
      inputs: {
        roomTitle: 'Demo Room', pm25EntityId: 'sensor.demo_pm25', aqiEntityId: 'sensor.demo_aqi',
        autoModeEntityId: 'select.demo_mode', fanEntityId: 'fan.demo_purifier', modeEntityId: 'select.demo_fan_mode',
      },
    } : item);
  });
const unknownProjection = infoNode('output');
unknownProjection.binding.projection = 'humidifier-state@1';
reject('humidifier-info-unknown-projection', 'The projection literal is closed at humidifier-info@1.', unknownProjection,
  { code: 'unknown_variant', pointer: `${T}/binding/projection` });
const unknownInfo = infoNode('output');
unknownInfo.binding.info = 'supply';
reject('humidifier-info-unknown-info', 'The projected Info field is one of the ten Humidifier Info fields.', unknownInfo,
  { code: 'unknown_variant', pointer: `${T}/binding/info` });
const wrongInfo = infoNode('output');
wrongInfo.binding.info = 4;
reject('humidifier-info-wrong-info', 'The projected Info field must be a closed string literal.', wrongInfo,
  { code: 'invalid_value', pointer: `${T}/binding/info` });
for (const key of ['loading', 'unavailable']) {
  const node = infoNode('output');
  delete node.props.labels[key];
  reject(`humidifier-info-missing-${key}`, `The projected Status Pill requires authored ${key} copy.`, node,
    { code: 'missing_required', pointer: `${T}/props/labels/${key}` });
}
for (const key of ['tankFault', 'waterFault']) {
  const node = infoNode('output');
  delete node.props.labels[key];
  reject(`humidifier-info-missing-${key === 'tankFault' ? 'tank' : 'water'}-fault`, `Inline fault feedback requires the ${key} label.`, node,
    { code: 'missing_required', pointer: `${T}/props/labels/${key}` });
}
const wrongFault = infoNode('output');
wrongFault.props.labels.tankFault = 4;
reject('humidifier-info-wrong-fault-label', 'Humidifier fault labels are nonblank authored strings.', wrongFault,
  { code: 'invalid_value', pointer: `${T}/props/labels/tankFault` });
for (const key of ['value', 'detail', 'tone'] as const) {
  const node = infoNode('output');
  node.props[key] = key === 'tone' ? 'neutral' : { type: 'literal', value: 'Generic' };
  reject(`humidifier-info-generic-${key}`, `A projected Status Pill refuses the generic ${key} field.`, node,
    { code: 'unknown_field', pointer: `${T}/props/${key}` });
}
const genericProjected = generic();
genericProjected.binding = structuredClone(infoNode('output').binding);
reject('humidifier-info-projected-binding-generic-props', 'A projection tag never resumes the ordinary Status Pill props grammar.', genericProjected,
  { code: 'unknown_field', pointer: `${T}/props/detail` });
for (const [name, set, pointer] of [
  ['action', (node: J) => { node.action = { type: 'back' }; }, `${T}/action`],
  ['family', (node: J) => { node.props.family = 'water'; }, `${T}/props/family`],
  ['options', (node: J) => { node.props.options = []; }, `${T}/props/options`],
  ['failed-copy', (node: J) => { node.props.labels.failed = "Didn't Respond"; }, `${T}/props/labels/failed`],
  ['footnote-copy', (node: J) => { node.props.labels.footnote = 'Note'; }, `${T}/props/labels/footnote`],
] as const) {
  const node = infoNode('output');
  set(node);
  reject(`humidifier-info-legacy-${name}`, `The projected wire keeps no legacy ${name}.`, node,
    { code: 'unknown_field', pointer });
}

const shipped = shippedCapabilities(root);
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8')) as { cases: J[] };
const own = (file: string) => /^(accept|reject)\/(?:pending-)?humidifier-info-/.test(file);
index.cases = index.cases.filter(entry => !own(String(entry.file)));
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) {
  if (own(`${folder}/${name}`)) unlinkSync(path.join(root, folder, name));
}

const baselineDocument = structuredClone(base.document);
baselineDocument.pages[PAGE].components = [infoNode('output')];
baselineDocument.dataSources.push(structuredClone(source));
const baselineCapabilities = compileCompositionDocument(baselineDocument).capabilities;
if (!baselineCapabilities.includes(STATUS_PILL_HUMIDIFIER_INFO_CAPABILITY))
  throw new Error('Humidifier Info did not demand its pending capability');

const problems: string[] = [];
for (const item of cases) {
  const draft = structuredClone(base);
  draft.document.pages[PAGE].components = structuredClone(item.nodes);
  draft.document.dataSources.push(structuredClone(source));
  item.tweak?.(draft.document);
  let studioIssue: J | undefined;
  let compiled = true;
  try { draft.capabilities = compileCompositionDocument(draft.document).capabilities; }
  catch {
    compiled = false;
    draft.capabilities = [...baselineCapabilities];
  }
  try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft))); }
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
  const { file, entry } = placeCase(
    item.name, item.note, item.reject ? 'reject' : 'accept', shippedIssue(shipped, draft.capabilities), studioIssue,
  );
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  index.cases.push(entry);
}
if (problems.length) throw new Error(problems.join('\n'));
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${cases.length} Humidifier Info publication cases`);
