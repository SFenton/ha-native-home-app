/** Refresh the pending Humidifier Choice publication cases with `npx tsx scripts/generate-humidifier-choice-corpus.ts`. */
import assert from 'node:assert/strict';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  HUMIDIFIER_CHOICE_CAPABILITY, HUMIDIFIER_CHOICE_PROJECTION, humidifierChoiceCommands,
  humidifierChoiceValues, type HumidifierChoiceCommand,
} from '../src/shared/composition/humidifier-choice';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const base = read('accept/fixture-composition-first-slice.json');
const source = read('accept/component-example-humidifier-sheet.json').document.dataSources.find(
  (item: { id: string }) => item.id === 'humidifier-main',
);
assert(source);
const node = (command: HumidifierChoiceCommand) => ({
  id: 'typed-humidifier-choice', title: 'Humidifier Choice', type: 'bound-control', layout: { span: 1 },
  binding: { projection: HUMIDIFIER_CHOICE_PROJECTION, sourceId: 'humidifier-main', command },
  props: {
    kind: 'choice', options: humidifierChoiceValues[command].map(value => ({ value, label: value })),
    labels: { loading: 'Loading', unavailable: 'Unavailable', failed: "Didn't Respond",
      ...(command === 'presets' ? { footnote: 'Choose a quick preset.' } : { tankFault: 'Reinsert tank.', waterFault: 'Refill tank.' }) },
    ...(command === 'presets' ? { faultFeedback: 'shared' } : {}),
  },
});
const pathToChoice = '/document/pages/2/components/0';
const shipped = shippedCapabilities(root);
const entries: { file: string; entry: ReturnType<typeof placeCase>['entry']; envelope: unknown }[] = [];
const manifests = new Map<HumidifierChoiceCommand, string[]>();

function add(name: string, note: string, command: HumidifierChoiceCommand, expected?: { code: string; pointer: string },
  transform: (value: ReturnType<typeof node>) => unknown = value => value) {
  const envelope = structuredClone(base);
  envelope.document.pages[2].components = [transform(node(command))];
  envelope.document.dataSources.push(source);
  const compiled = expected ? manifests.get(command) : compileCompositionDocument(envelope.document).capabilities;
  assert(compiled?.includes(HUMIDIFIER_CHOICE_CAPABILITY));
  envelope.capabilities = compiled;
  let actual: { code: string; pointer: string; capability?: string } | undefined;
  try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [{ code, pointer, capability }] = error.issues;
    actual = { code, pointer, ...(capability === undefined ? {} : { capability }) };
  }
  assert.deepEqual(actual, expected, name);
  if (!expected) manifests.set(command, compiled);
  entries.push({ ...placeCase(`humidifier-choice-${name}`, note, expected ? 'reject' : 'accept',
    shippedIssue(shipped, compiled), actual), envelope });
}

for (const command of humidifierChoiceCommands) {
  add(command, `A generic Choice presents the retained Humidifier ${command} command without a raw action.`, command);
}
function reject(name: string, note: string, code: string, at: string,
  transform: Parameters<typeof add>[4], command: HumidifierChoiceCommand = 'mode') {
  add(name, note, command, { code, pointer: `${pathToChoice}/${at}` }, transform);
}
reject('missing-binding', 'Projected Choice copy requires a typed binding.', 'missing_required', 'binding',
  ({ binding: _binding, ...rest }) => rest);
reject('non-object-binding', 'A Choice binding must be an object.', 'invalid_value', 'binding',
  value => ({ ...value, binding: null }));
reject('missing-projection', 'The typed binding requires its versioned discriminator.', 'missing_required', 'binding/projection',
  value => ({ ...value, binding: { command: 'mode', sourceId: 'humidifier-main' } }));
reject('unknown-projection', 'An unknown projection never falls back to generic Choice.', 'unknown_variant', 'binding/projection',
  value => ({ ...value, binding: { ...value.binding, projection: 'humidifier-choice@2' } }));
reject('missing-command', 'The binding requires one exact provider command.', 'missing_required', 'binding/command',
  value => ({ ...value, binding: { projection: HUMIDIFIER_CHOICE_PROJECTION, sourceId: 'humidifier-main' } }));
reject('non-string-command', 'A provider command must be a string.', 'invalid_value', 'binding/command',
  value => ({ ...value, binding: { ...value.binding, command: 1 } }));
reject('unknown-command', 'A projected Choice cannot dispatch other commands.', 'unknown_variant', 'binding/command',
  value => ({ ...value, binding: { ...value.binding, command: 'timer' } }));
reject('missing-source', 'A Choice source must refer to a declared model.', 'invalid_reference', 'binding/sourceId',
  value => ({ ...value, binding: { ...value.binding, sourceId: 'missing' } }));
reject('wrong-source', 'An entity cannot stand in for the retained model.', 'binding_type', 'binding/sourceId',
  value => ({ ...value, binding: { ...value.binding, sourceId: base.document.dataSources[0].id } }));
reject('empty-options', 'At least one provider value must be available to choose.', 'limit_exceeded', 'props/options',
  value => ({ ...value, props: { ...value.props, options: [] } }));
reject('duplicate-option', 'A provider value cannot mount twice in the same control.', 'invalid_combination', 'props/options/1/value',
  value => ({ ...value, props: { ...value.props, options: [value.props.options[0], value.props.options[0]] } }));
reject('noncanonical-level', 'A Mist Preset must use its canonical level string.', 'invalid_combination', 'props/options/0/value',
  value => ({ ...value, props: { ...value.props, options: [{ value: '01', label: 'Low' }] } }), 'presets');
reject('warm-level', 'Warm Mist accepts only the four levels from Off through High.', 'invalid_combination', 'props/options/0/value',
  value => ({ ...value, props: { ...value.props, options: [{ value: '4', label: 'Extra' }] } }), 'warm');
reject('missing-failed-copy', 'A Choice must supply the provider refusal message.', 'missing_required', 'props/labels/failed',
  value => ({ ...value, props: { ...value.props, labels: { loading: 'Loading', unavailable: 'Unavailable' } } }));
reject('missing-inline-fault-copy', 'Without shared feedback the Choice must supply both inline fault labels.',
  'missing_required', 'props/labels/tankFault', value => {
    const { tankFault: _tankFault, ...labels } = value.props.labels;
    return { ...value, props: { ...value.props, labels } };
  });
reject('raw-action', 'The provider owns dispatch; an option cannot author a raw action.', 'unknown_field', 'props/options/0/action',
  value => ({ ...value, props: { ...value.props, options: [{ ...value.props.options[0], action: { type: 'back' } }] } }));

const index = read('index.json') as { cases: { file: string }[] };
const updatedFiles = new Set(entries.map(({ file }) => file));
for (const { file } of index.cases) {
  if (/^(accept|reject)\/(?:pending-)?humidifier-choice-[a-z0-9-]+\.json$/.test(file) && !updatedFiles.has(file)) {
    unlinkSync(path.join(root, file));
  }
}
index.cases = index.cases.filter(entry => !/^(accept|reject)\/(?:pending-)?humidifier-choice-/.test(entry.file));
for (const { file, entry, envelope } of entries) {
  writeFileSync(path.join(root, file), `${JSON.stringify(envelope)}\n`);
  index.cases.push({ ...entry, file });
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${entries.length} Humidifier Choice publication cases.`);
