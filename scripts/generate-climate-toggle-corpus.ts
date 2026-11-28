/** Refresh with `npx tsx scripts/generate-climate-toggle-corpus.ts`. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { CLIMATE_TOGGLE_CAPABILITY, CLIMATE_TOGGLE_PROJECTION } from '../src/shared/composition/climate';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError, type CompositionIssue } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const base = read('accept/fixture-composition-first-slice.json');
const sources = ['switch', 'input_boolean', 'sensor'].map(domain => ({
  id: `typed-${domain}`, kind: 'model', model: 'climate@1',
  inputs: { entityId: `${domain}.demo_zone`, rangeCommitEntityIds: [] },
}));
const toggle = {
  id: 'typed-climate-toggle', title: 'Zone Economy', type: 'bound-control', layout: { span: 1 },
  icon: { type: 'sf-symbol', name: 'leaf', rendering: 'canonical', unavailable: 'fallback' },
  binding: { projection: CLIMATE_TOGGLE_PROJECTION, sourceId: 'typed-switch' },
  props: { kind: 'toggle', hint: '', loadingText: 'Reading Zone', unavailableText: 'Zone Unavailable', errorText: 'Try Again' },
};
const bind = (sourceId: string) => ({ ...toggle, binding: { ...toggle.binding, sourceId } });
const envelopeFor = (node: unknown) => {
  const envelope = structuredClone(base);
  envelope.document.pages[2].components.push(node);
  envelope.document.dataSources.push(...sources);
  return envelope;
};
const capabilities = compileCompositionDocument(envelopeFor(toggle).document).capabilities;
assert(capabilities.includes(CLIMATE_TOGGLE_CAPABILITY) && !capabilities.includes('sh.climate-toggle@1'));
const shipped = shippedCapabilities(root);
const index = read('index.json') as { cases: { file: string }[] };
const { binding: _binding, ...unbound } = toggle;
const cases: { name: string; note: string; node: unknown; code?: CompositionIssue['code']; at?: string }[] = [
  { name: 'switch', note: 'A generic Toggle binds a Climate source targeting a switch.', node: toggle },
  { name: 'input-boolean', note: 'The same command can target an input boolean.', node: bind('typed-input_boolean') },
  { name: 'missing-binding', note: 'Typed copy requires a source binding.', node: unbound, code: 'missing_required', at: 'binding' },
  { name: 'unknown-projection', note: 'A typo cannot become an ordinary toggle.',
    node: { ...toggle, binding: { ...toggle.binding, projection: 'climate-switch@1' } },
    code: 'unknown_variant', at: 'binding/projection' },
  { name: 'missing-source', note: 'The source must exist.', node: bind('absent'),
    code: 'invalid_reference', at: 'binding/sourceId' },
  { name: 'wrong-model', note: 'A raw entity source does not own a Climate command.', node: bind(base.document.dataSources[0].id),
    code: 'binding_type', at: 'binding/sourceId' },
  { name: 'wrong-domain', note: 'A Climate source can read sensors but cannot toggle one.', node: bind('typed-sensor'),
    code: 'binding_type', at: 'binding/sourceId' },
  { name: 'raw-action', note: 'The provider owns the command, not a raw handler.', node: { ...toggle, onAction: { type: 'back' } },
    code: 'unknown_field', at: 'onAction' },
  { name: 'mixed-command', note: 'The binding has a single command; a caller cannot override it.',
    node: { ...toggle, binding: { ...toggle.binding, command: 'turn_on' } }, code: 'unknown_field', at: 'binding/command' },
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
  assert.deepEqual(issue, code ? { code, pointer: `/document/pages/2/components/1/${at}` } : undefined, name);
  return { ...placeCase(`climate-toggle-${name}`, note, issue ? 'reject' : 'accept', shippedIssue(shipped, capabilities), issue), envelope };
});
const files = new Set(entries.map(({ file }) => file));
index.cases = index.cases.filter(({ file }) => !files.has(file));
for (const { file, entry, envelope } of entries) {
  writeFileSync(path.join(root, file), `${JSON.stringify(envelope)}\n`);
  index.cases.push({ ...entry, file });
}
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${entries.length} Climate Toggle publication cases.`);
