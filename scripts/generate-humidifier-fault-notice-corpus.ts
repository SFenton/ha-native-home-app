/**
 * Writes only the `humidifier-shared-*` publication cases for the pending
 * `sh.humidifier-fault-notice@1` contract.
 *
 *   tsx scripts/generate-humidifier-fault-notice-corpus.ts
 *
 * Each rejection starts from a compiling envelope, so the Studio issue remains
 * isolated behind the shipped target's pending-capability refusal.
 */
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

type J = Record<string, any>;
const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base: J = JSON.parse(readFileSync(path.join(root, 'accept/family-humidifier-scheduling.json'), 'utf8'));
const prefix = 'humidifier-shared-';

interface Case {
  name: string;
  note: string;
  outcome: 'accept' | 'reject';
  controls: J[];
  tweak?: (envelope: J) => void;
}
const cases: Case[] = [];
const control = (kind: string, id = kind): J => {
  const value = structuredClone(base.document.pages[0].components[0]);
  value.id = id;
  value.title = kind === 'humidifier-fault-notice' ? 'Humidifier fault' : 'Power';
  value.props.control = kind;
  if (kind === 'humidifier-fault-notice') delete value.props.options;
  else value.props.options = [];
  return value;
};
const accept = (name: string, note: string, controls: J[]) =>
  cases.push({ name: prefix + name, note, outcome: 'accept', controls });
const reject = (name: string, note: string, controls: J[], tweak: (envelope: J) => void) =>
  cases.push({ name: prefix + name, note, outcome: 'reject', controls, tweak });

accept('notice', 'A passive Humidifier fault notice binds to the existing humidifier source and needs the pending shared-fault capability.', [
  control('humidifier-fault-notice'),
]);
const suppressor = control('humidifier-power', 'humidifier-power-suppressed');
suppressor.props.faultFeedback = 'shared';
delete suppressor.props.labels.tankFault;
delete suppressor.props.labels.waterFault;
accept('suppressor', 'An existing Humidifier atom explicitly gives its shared fault feedback to one authored notice and may omit the two unused fault labels.', [
  suppressor,
]);
reject('notice-options', 'The passive notice has no options; choices belong to interactive legacy atoms.', [
  control('humidifier-fault-notice'),
], envelope => { envelope.document.pages[0].components[0].props.options = []; });
reject('notice-missing-tank-copy', 'A notice still requires the authored tank-fault copy.', [
  control('humidifier-fault-notice'),
], envelope => { delete envelope.document.pages[0].components[0].props.labels.tankFault; });
reject('legacy-missing-water-copy', 'Legacy Humidifier atoms still require both fault labels unless they explicitly opt into shared feedback.', [
  control('humidifier-power'),
], envelope => { delete envelope.document.pages[0].components[0].props.labels.waterFault; });
reject('suppression-wrong-kind', 'Shared fault suppression is never accepted on another device kind.', [
  control('humidifier-power'),
], envelope => {
  const node = envelope.document.pages[0].components[0];
  envelope.document.dataSources.push({
    id: 'source-fan', kind: 'model', model: 'bathroom-fan@1', inputs: {
      id: 'synthetic-fan', roomTitle: 'Synthetic Room', autoUnlockEntityId: 'input_boolean.demo_auto_unlock',
      deadlineEntityId: 'input_datetime.demo_deadline', lockEntityId: 'input_boolean.demo_lock',
      pendingEntityId: 'input_boolean.demo_pending', powerEntityId: 'switch.demo_fan',
      scriptService: 'synthetic_fan_command', timerEntityId: 'timer.demo_timer',
    },
  });
  const props = node.props;
  props.control = 'fan-power';
  props.faultFeedback = 'shared';
  node.binding.sourceId = 'source-fan';
});

const envelope = (item: Case) => {
  const draft = structuredClone(base);
  draft.document.pages[0].components = structuredClone(item.controls);
  return draft;
};

const ownFile = (file: unknown) => {
  const value = String(file);
  return value.startsWith(`accept/${prefix}`) || value.startsWith(`reject/${prefix}`)
    || value.startsWith(`reject/pending-${prefix}`);
};
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8')) as { cases: J[] };
const old = index.cases.findIndex(entry => ownFile(entry.file));
const slot = old < 0 ? index.cases.length : old;
index.cases = index.cases.filter(entry => !ownFile(entry.file));
for (const folder of ['accept', 'reject']) {
  for (const name of readdirSync(path.join(root, folder))) {
    if (ownFile(`${folder}/${name}`)) unlinkSync(path.join(root, folder, name));
  }
}

const shipped = shippedCapabilities(root);
const written: J[] = [];
for (const item of cases) {
  const draft = envelope(item);
  draft.capabilities = compileCompositionDocument(draft.document).capabilities;
  item.tweak?.(draft);
  let issue: J | undefined;
  if (item.outcome === 'reject') {
    try {
      decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft)));
      throw new Error(`${item.name} was accepted`);
    } catch (error) {
      if (!(error instanceof CompositionValidationError)) throw error;
      const [first] = error.issues;
      issue = { code: first.code, pointer: first.pointer, ...(first.capability ? { capability: first.capability } : {}) };
    }
  } else {
    decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(draft)));
  }
  const placed = placeCase(item.name, item.note, item.outcome, shippedIssue(shipped, draft.capabilities), issue);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(draft)}\n`);
  written.push(placed.entry);
}
index.cases.splice(slot, 0, ...written);
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${cases.length} humidifier fault cases (${cases.filter(item => item.outcome === 'accept').length} pending accepts)`);
