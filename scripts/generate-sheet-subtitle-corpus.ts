import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { SHEET_SUBTITLE_CAPABILITY } from '../src/shared/composition/sheet-subtitle';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

type J = Record<string, any>;
const studioRoot = path.resolve(import.meta.dirname, '../contract/corpus');
const roots = [studioRoot, ...(process.env.NATIVE_CORPUS ? [path.resolve(process.env.NATIVE_CORPUS)] : [])];
const valid = JSON.parse(readFileSync(path.join(studioRoot, 'accept/fixture-composition-first-slice.json'), 'utf8'));
valid.document.dataSources.push({
  id: 'grill', kind: 'model', model: 'grill@1',
  inputs: { title: 'Grill', roomTitle: 'Patio', stateEntityId: 'sensor.demo_grill', details: [{ title: 'Probe', entityId: 'sensor.demo_grill_probe', icon: 'thermometer.medium' }] },
});
valid.document.modals[0].presentation.subtitle = {
  type: 'read',
  from: { type: 'source', sourceId: 'grill', path: ['stateText'] },
  as: 'string', missing: 'unavailable', fallback: 'Unavailable',
};
valid.capabilities = compileCompositionDocument(valid.document, {
  tileInkDefault: valid.capabilities.includes('sh.tile-ink-default@1'),
}).capabilities;

function firstIssue(envelope: J) {
  try { decodeCompositionPublication(Buffer.from(`${JSON.stringify(envelope)}\n`)); return undefined; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [issue] = error.issues;
    return issue && { code: issue.code, pointer: issue.pointer, ...(issue.capability ? { capability: issue.capability } : {}) };
  }
}

const cases: { name: string; note: string; envelope: J; outcome: 'accept' | 'reject' }[] = [
  { name: 'sheet-subtitle-read', note: 'A modal root reads its live room-device stateText into the system navigation subtitle.', envelope: valid, outcome: 'accept' },
];
const missing = structuredClone(valid);
missing.capabilities = missing.capabilities.filter((capability: string) => capability !== SHEET_SUBTITLE_CAPABILITY);
cases.push({
  name: 'sheet-subtitle-capability-missing',
  note: 'An authored sheet subtitle must declare sh.sheet-subtitle@1 in the publication manifest.',
  envelope: missing, outcome: 'reject',
});
const reference = structuredClone(valid);
reference.document.modals[0].presentation.subtitle.from.sourceId = 'missing-source';
cases.push({
  name: 'sheet-subtitle-invalid-reference',
  note: 'A sheet subtitle read names an existing source.',
  envelope: reference, outcome: 'reject',
});
const type = structuredClone(valid);
type.document.modals[0].presentation.subtitle.as = 'number';
cases.push({
  name: 'sheet-subtitle-invalid-type',
  note: 'A sheet subtitle read resolves as string text, never another value type.',
  envelope: type, outcome: 'reject',
});
const removed = structuredClone(valid);
delete removed.document.modals[0].presentation.subtitle;
removed.capabilities = compileCompositionDocument(removed.document, {
  tileInkDefault: removed.capabilities.includes('sh.tile-ink-default@1'),
}).capabilities;
cases.push({
  name: 'sheet-subtitle-removed',
  note: 'Removing the optional root subtitle restores an envelope that needs no sheet-subtitle capability.',
  envelope: removed, outcome: 'accept',
});

for (const root of roots) {
  const entries = cases.map(item => {
    const issue = item.outcome === 'reject' ? firstIssue(item.envelope) : undefined;
    if (item.outcome === 'reject' && !issue) throw new Error(`${item.name} must be rejected`);
    const placed = placeCase(item.name, item.note, item.outcome, shippedIssue(shippedCapabilities(root), item.envelope.capabilities), issue);
    writeFileSync(path.join(root, placed.file), `${JSON.stringify(item.envelope)}\n`);
    return placed.entry;
  });
  const indexPath = path.join(root, 'index.json');
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const family = /^(?:accept|reject)\/(?:pending-)?sheet-subtitle-/;
  const next = new Set(entries.map((entry: J) => entry.file));
  for (const item of index.cases as J[]) if (family.test(item.file) && !next.has(item.file)) unlinkSync(path.join(root, item.file));
  index.cases = index.cases.filter((item: J) => !family.test(item.file));
  index.cases.push(...entries);
  writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
}
