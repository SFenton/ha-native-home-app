/**
 * Captures the signed-audit shared corpus for the pending `sh.row-humidifier-activities@1` projection.
 * Run with `npx tsx scripts/generate-humidifier-activities-corpus.ts`.
 */
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  HUMIDIFIER_ACTIVITIES_PROJECTION, ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY,
} from '../src/shared/composition/humidifier-activities';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

type J = Record<string, any>;
type Case = {
  name: string;
  note: string;
  node: J;
  reject?: { code: string; pointer: string };
  tweak?: (document: J) => void;
};
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const PAGE = 2;
const T = '/document/pages/2/components/0';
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
const row = (): J => ({
  id: 'humidifier-activities', title: 'Activities', type: 'row-collection', layout: { span: 1 },
  props: {
    providerId: source.id, projection: HUMIDIFIER_ACTIVITIES_PROJECTION,
    loadingText: 'Loading', emptyText: 'Nothing Scheduled', unavailableText: 'Unavailable',
    errorText: "Couldn't Update", staleText: 'Showing earlier activities',
  },
});
const cases: Case[] = [];
const accept = (name: string, note: string, node: J) => cases.push({ name: `pending-${name}`, note, node });
const reject = (name: string, note: string, node: J, expect: Case['reject'], tweak?: Case['tweak']) =>
  cases.push({ name, note, node, reject: expect, tweak });

accept('humidifier-activities', 'A generic List reads provider-owned activities from one exact Humidifier model.', row());
const message = row();
message.props.emptyMessage = { type: 'literal', value: 'Add a schedule in Home Assistant.' };
accept('humidifier-activities-empty-message', 'The projected List keeps the authored empty detail and its existing list-parts demand.', message);
const rawAction = row();
rawAction.props.rowAction = { type: 'back' };
reject('humidifier-activities-row-action', 'A provider-owned activities projection rejects an authored row action.', rawAction,
  { code: 'invalid_combination', pointer: `${T}/props/rowAction` });
for (const refreshable of [false, true]) {
  const node = row();
  node.props.refreshable = refreshable;
  reject(`humidifier-activities-refreshable-${refreshable}`, `A projected activities List rejects the authored refreshable field even when ${refreshable}.`, node,
    { code: 'invalid_combination', pointer: `${T}/props/refreshable` });
}
reject('humidifier-activities-missing-source', 'A projected activities List must name a declared provider.', row(),
  { code: 'invalid_reference', pointer: `${T}/props/providerId` }, document => {
    document.dataSources = document.dataSources.filter((item: J) => item.id !== source.id);
  });
reject('humidifier-activities-wrong-source', 'The activities projection accepts only the exact Humidifier model source.', row(),
  { code: 'binding_type', pointer: `${T}/props/providerId` }, document => {
    document.dataSources = document.dataSources.map((item: J) => item.id === source.id
      ? { id: source.id, kind: 'ha-entity', entityId: { type: 'literal', value: 'switch.demo_power' } }
      : item);
  });
const unknown = row();
unknown.props.projection = 'humidifier-activities-other@1';
reject('humidifier-activities-unknown-projection', 'The activities projection is a closed wire literal.', unknown,
  { code: 'unknown_variant', pointer: `${T}/props/projection` });

const shipped = shippedCapabilities(root);
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8')) as { cases: J[] };
const own = (file: string) => /^(accept|reject)\/(?:pending-)?humidifier-activities/.test(file);
index.cases = index.cases.filter(entry => !own(String(entry.file)));
for (const folder of ['accept', 'reject']) for (const name of readdirSync(path.join(root, folder))) {
  if (own(`${folder}/${name}`)) unlinkSync(path.join(root, folder, name));
}
const baselineDocument = structuredClone(base.document);
baselineDocument.pages[PAGE].components = [row()];
baselineDocument.dataSources.push(structuredClone(source));
const baselineCapabilities = compileCompositionDocument(baselineDocument).capabilities;
if (!baselineCapabilities.includes(ROW_HUMIDIFIER_ACTIVITIES_CAPABILITY))
  throw new Error('Humidifier Activities did not demand its pending capability');

const problems: string[] = [];
for (const item of cases) {
  const draft = structuredClone(base);
  draft.document.pages[PAGE].components = [structuredClone(item.node)];
  draft.document.dataSources.push(structuredClone(source));
  item.tweak?.(draft.document);
  draft.capabilities = [...baselineCapabilities];
  if (!item.reject) draft.capabilities = compileCompositionDocument(draft.document).capabilities;
  let studioIssue: J | undefined;
  try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft))); } catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [first] = error.issues;
    studioIssue = { code: first.code, pointer: first.pointer, ...(first.capability ? { capability: first.capability } : {}) };
  }
  if (item.reject) {
    if (!studioIssue) problems.push(`${item.name} was accepted`);
    else if (studioIssue.code !== item.reject.code || studioIssue.pointer !== item.reject.pointer)
      problems.push(`${item.name}: expected ${JSON.stringify(item.reject)}, Studio gave ${JSON.stringify(studioIssue)}`);
  } else if (studioIssue) {
    problems.push(`${item.name} did not decode: ${JSON.stringify(studioIssue)}`);
  }
  const { file, entry } = placeCase(item.name, item.note, item.reject ? 'reject' : 'accept', shippedIssue(shipped, draft.capabilities), studioIssue);
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  index.cases.push(entry);
}
if (problems.length) throw new Error(problems.join('\n'));
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${cases.length} Humidifier Activities publication cases`);
