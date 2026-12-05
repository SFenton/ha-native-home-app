/** Refresh the shared Humidifier alert cases, optionally targeting the Native corpus directory. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError, type CompositionIssue } from '../src/shared/composition/json';
import { HUMIDIFIER_FAULT_PROJECTION } from '../src/shared/composition/room-devices';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const studioRoot = path.resolve(import.meta.dirname, '../contract/corpus');
const root = process.argv[2] ? path.resolve(process.argv[2]) : studioRoot;
const read = (folder: string, name: string) => JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
const base = read(studioRoot, 'accept/fixture-composition-first-slice.json');
const source = read(studioRoot, 'accept/component-example-humidifier-sheet.json').document.dataSources.find(
  (item: { id: string }) => item.id === 'humidifier-main',
);
assert(source);

const alert = {
  id: 'typed-humidifier-fault', title: 'Humidifier Fault', type: 'inline-alert', layout: { span: 1 },
  icon: { type: 'sf-symbol', name: 'exclamationmark.triangle.fill', rendering: 'canonical', unavailable: 'fallback' },
  binding: { projection: HUMIDIFIER_FAULT_PROJECTION, sourceId: source.id },
  props: { labels: { tankFault: 'Reseat the water tank.', waterFault: 'Refill the water tank.' } },
};
const envelopeFor = (node: unknown) => {
  const envelope = structuredClone(base);
  envelope.document.pages[2].components = [node];
  envelope.document.dataSources.push(source);
  return envelope;
};
const capabilities = compileCompositionDocument(envelopeFor(alert).document).capabilities;
assert(capabilities.includes('sh.inline-alert-humidifier-fault@1'));
const shipped = shippedCapabilities(root);
const index = read(root, 'index.json') as { cases: { file: string }[] };
const { binding: _binding, ...unbound } = alert;
const cases: { name: string; note: string; node: unknown; code?: CompositionIssue['code']; at?: string }[] = [
  { name: 'alert', note: 'An Inline Alert draws the typed Humidifier fault without a control or service.', node: alert },
  { name: 'missing-binding', note: 'The closed alert must bind to its provider.', node: unbound,
    code: 'missing_required', at: 'binding' },
  { name: 'missing-source-id', note: 'The binding requires an explicit source ID.',
    node: { ...alert, binding: { projection: HUMIDIFIER_FAULT_PROJECTION } },
    code: 'missing_required', at: 'binding/sourceId' },
  { name: 'wrong-source', note: 'A raw entity cannot supply Humidifier faults.',
    node: { ...alert, binding: { ...alert.binding, sourceId: base.document.dataSources[0].id } },
    code: 'binding_type', at: 'binding/sourceId' },
  { name: 'missing-source', note: 'The bound Humidifier model must exist.',
    node: { ...alert, binding: { ...alert.binding, sourceId: 'absent-humidifier' } },
    code: 'invalid_reference', at: 'binding/sourceId' },
  { name: 'unknown-projection', note: 'The alert accepts one exact fault projection.',
    node: { ...alert, binding: { ...alert.binding, projection: 'raw-fault@1' } },
    code: 'unknown_variant', at: 'binding/projection' },
  { name: 'raw-action', note: 'The alert cannot dispatch a service or navigate.',
    node: { ...alert, action: { type: 'back' } }, code: 'unknown_field', at: 'action' },
  { name: 'visibility', note: 'The provider owns whether the warning appears.',
    node: { ...alert, visibleWhen: {} }, code: 'unknown_field', at: 'visibleWhen' },
  { name: 'generic-props', note: 'The projection does not accept generic tone overrides.',
    node: { ...alert, props: { ...alert.props, tone: 'success' } }, code: 'unknown_field', at: 'props/tone' },
  { name: 'missing-fault-copy', note: 'The author must supply both fault messages.',
    node: { ...alert, props: { labels: { waterFault: 'Refill the water tank.' } } },
    code: 'missing_required', at: 'props/labels/tankFault' },
  { name: 'blank-fault-copy', note: 'A known fault cannot be replaced by an empty warning.',
    node: { ...alert, props: { labels: { ...alert.props.labels, waterFault: '  ' } } },
    code: 'invalid_value', at: 'props/labels/waterFault' },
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
  return { ...placeCase(`humidifier-fault-inline-${name}`, note, issue ? 'reject' : 'accept',
    shippedIssue(shipped, capabilities), issue), envelope };
});
const files = new Set(entries.map(({ file }) => file));
index.cases = index.cases.filter(({ file }) => !files.has(file));
for (const { file, entry, envelope } of entries) {
  writeFileSync(path.join(root, file), `${JSON.stringify(envelope)}\n`);
  index.cases.push({ ...entry, file });
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${entries.length} Humidifier fault publication cases.`);
