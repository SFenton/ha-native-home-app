/** Refresh with `npx tsx scripts/generate-climate-presentation-corpus.ts`. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { CLIMATE_MENUS_CAPABILITY, type ClimateSource } from '../src/shared/composition/climate';
import { climateMenusFrom } from '../src/shared/composition/climate-presentation-edit';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError, type CompositionIssue } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = resolve(import.meta.dirname, '../contract/corpus');
const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8')) as { cases: { file: string }[] };
const base = JSON.parse(readFileSync(join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const rawSourceId = base.document.dataSources[0].id;
const plain = { id: 'plain-zone', kind: 'model', model: 'climate@1', inputs: { entityId: 'climate.demo_zone', rangeCommitEntityIds: [] } } satisfies ClimateSource;
const eco = { ...plain, id: 'eco-zone', inputs: { ...plain.inputs, effectiveAway: {
  ecoEntityId: 'climate.demo_eco', modeEntityId: 'sensor.demo_mode', fallbackEntityId: 'binary_sensor.demo_away',
} } } satisfies ClimateSource;
const sensor = { ...plain, id: 'sensor-zone', inputs: { ...plain.inputs, entityId: 'sensor.demo_zone' } } satisfies ClimateSource;
const core = { id: 'zone-controls', title: 'Zone Control', layout: { span: 1 as const } };
const hub = climateMenusFrom({ ...core, type: 'bound-control', props: { kind: 'choice', unavailableText: 'Offline' } }, plain.id);
const envelopeFor = (node: unknown) => {
  const envelope = structuredClone(base);
  envelope.document.pages[2].components.push(node);
  envelope.document.dataSources.push(plain, eco, sensor);
  return envelope;
};
const hubCaps = compileCompositionDocument(envelopeFor(hub).document).capabilities;
assert(hubCaps.includes(CLIMATE_MENUS_CAPABILITY) && !hubCaps.includes('sh.climate-hub@1'));
const bind = (node: typeof hub, sourceId: string) =>
  ({ ...node, binding: { ...node.binding, sourceId } });
const mode = hub.props.menus.modes[0];
const cases: { name: string; capabilities: string[]; note: string; node: unknown; code?: CompositionIssue['code']; at?: string }[] = [
  { name: 'menus', capabilities: hubCaps, note: 'A generic Choice configures ordered thermostat menus with an optional Fan menu.', node: hub },
  { name: 'menus-raw-source', capabilities: hubCaps, note: 'An entity is not a typed menu provider.', node: bind(hub, rawSourceId), code: 'binding_type', at: 'binding/sourceId' },
  { name: 'menus-wrong-domain', capabilities: hubCaps, note: 'A Climate sensor cannot offer thermostat commands.', node: bind(hub, sensor.id), code: 'binding_type', at: 'binding/sourceId' },
  { name: 'menus-effective-away', capabilities: hubCaps, note: 'The menu commands cannot switch between climate targets.', node: bind(hub, eco.id), code: 'invalid_combination', at: 'binding/sourceId' },
  { name: 'menus-mixed-options', capabilities: hubCaps, note: 'Ordinary Choice options cannot be mixed into typed menus.',
    node: { ...hub, props: { ...hub.props, options: [] } }, code: 'unknown_field', at: 'props/options' },
  { name: 'menus-duplicate-mode', capabilities: hubCaps, note: 'Mode commands must have distinct values.',
    node: { ...hub, props: { ...hub.props, menus: { ...hub.props.menus, modes: [mode, { ...mode, label: 'Another mode' }] } } },
    code: 'invalid_combination', at: 'props/menus/modes' },
  { name: 'menus-duplicate-fan', capabilities: hubCaps, note: 'Fan commands must have distinct values.',
    node: { ...hub, props: { ...hub.props, menus: { ...hub.props.menus, fans: [mode, mode] } } }, code: 'invalid_combination', at: 'props/menus/fans' },
];
const shipped = shippedCapabilities(root);
const entries = cases.map(({ name, note, node, capabilities, code, at }) => {
  const envelope = envelopeFor(node);
  envelope.capabilities = capabilities;
  let issue: CompositionIssue | undefined;
  try { decodeCompositionPublication(Buffer.from(JSON.stringify(envelope))); }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    [issue] = error.issues;
  }
  assert.deepEqual(issue, code ? { code, pointer: `/document/pages/2/components/1/${at}` } : undefined, name);
  return { ...placeCase(`climate-presentation-${name}`, note, issue ? 'reject' : 'accept', shippedIssue(shipped, capabilities), issue), envelope };
});
const files = new Set(entries.map(({ file }) => file));
index.cases = index.cases.filter(({ file }) => !files.has(file));
for (const { file, entry, envelope } of entries) {
  writeFileSync(join(root, file), `${JSON.stringify(envelope)}\n`);
  index.cases.push({ ...entry, file });
}
writeFileSync(join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${entries.length} Climate presentation publication cases.`);
