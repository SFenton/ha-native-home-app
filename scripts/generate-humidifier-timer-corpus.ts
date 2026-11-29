/** Refresh the Timer publication cases with `npx tsx scripts/generate-humidifier-timer-corpus.ts`. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { HUMIDIFIER_TIMER_CAPABILITY, HUMIDIFIER_TIMER_PROJECTION } from '../src/shared/composition/humidifier-timer';
import { CompositionValidationError, type CompositionIssue } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const base = read('accept/fixture-composition-first-slice.json');
const source = read('accept/component-example-humidifier-sheet.json').document.dataSources.find(
  (item: { id: string }) => item.id === 'humidifier-main',
);
assert(source);

const timer = {
  id: 'typed-humidifier-timer', title: 'Turn Off In', type: 'bound-control', layout: { span: 1 },
  binding: { projection: HUMIDIFIER_TIMER_PROJECTION, sourceId: source.id, command: 'timer' },
  props: { kind: 'stepper', faultFeedback: 'shared',
    labels: { loading: 'Reading', unavailable: 'Unavailable', failed: "Didn't Respond", off: 'Off' } },
};
const envelopeFor = (value: unknown) => {
  const envelope = structuredClone(base);
  envelope.document.pages[2].components = [value];
  envelope.document.dataSources.push(source);
  return envelope;
};
const capabilities = compileCompositionDocument(envelopeFor(timer).document).capabilities;
assert(capabilities.includes(HUMIDIFIER_TIMER_CAPABILITY));
const shipped = shippedCapabilities(root);
const index = read('index.json') as { cases: { file: string }[] };
const { binding: _binding, ...unbound } = timer;
const { faultFeedback: _faultFeedback, ...inlineProps } = timer.props;
const cases: { name: string; note: string; node: unknown; code?: CompositionIssue['code']; at?: string }[] = [
  { name: 'stepper', note: 'A generic Stepper uses the typed Timer with provider-owned range and shared fault feedback.', node: timer },
  { name: 'missing-binding', note: 'Projected Timer copy requires a binding.', node: unbound,
    code: 'missing_required', at: 'binding' },
  { name: 'wrong-source', note: 'An entity cannot replace the typed Humidifier source.',
    node: { ...timer, binding: { ...timer.binding, sourceId: base.document.dataSources[0].id } },
    code: 'binding_type', at: 'binding/sourceId' },
  { name: 'unknown-command', note: 'The Timer accepts one exact provider command.',
    node: { ...timer, binding: { ...timer.binding, command: 'start' } },
    code: 'unknown_variant', at: 'binding/command' },
  { name: 'raw-action', note: 'A bound Timer cannot bypass its provider with a raw action.',
    node: { ...timer, action: { type: 'back' } }, code: 'unknown_field', at: 'action' },
  { name: 'range', note: 'A bound Timer cannot override the controller range.',
    node: { ...timer, props: { ...timer.props, range: { min: 0, max: 60, step: 1 } } },
    code: 'unknown_field', at: 'props/range' },
  { name: 'missing-inline-fault-copy', note: 'Inline feedback requires the tank and water messages.',
    node: { ...timer, props: inlineProps }, code: 'missing_required', at: 'props/labels/tankFault' },
];

const entries = cases.map(({ name, note, node, code, at }) => {
  const envelope = envelopeFor(node);
  envelope.capabilities = capabilities;
  let issue: CompositionIssue | undefined;
  try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    [issue] = error.issues;
  }
  assert.deepEqual(issue, code ? { code, pointer: `/document/pages/2/components/0/${at}` } : undefined, name);
  return { ...placeCase(`humidifier-timer-${name}`, note, issue ? 'reject' : 'accept',
    shippedIssue(shipped, capabilities), issue), envelope };
});
const files = new Set(entries.map(({ file }) => file));
index.cases = index.cases.filter(({ file }) => !files.has(file));
for (const { file, entry, envelope } of entries) {
  writeFileSync(path.join(root, file), `${JSON.stringify(envelope)}\n`);
  index.cases.push({ ...entry, file });
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${entries.length} Humidifier Timer publication cases.`);
