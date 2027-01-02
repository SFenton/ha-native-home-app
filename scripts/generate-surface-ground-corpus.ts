import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const envelope = JSON.parse(readFileSync(path.join(root, 'accept/family-sheet-fit.json'), 'utf8'));
envelope.document.dataSources.push({ id: 'source-weather-ground', kind: 'ha-entity', entityId: { type: 'literal', value: 'weather.demo_home' } });
const modal = envelope.document.modals[0];
modal.layout.ground = { type: 'scene', preset: { type: 'literal', value: 'neutral' } };
modal.presentation.appearance = 'dark';
modal.presentation.adaptive = false;
modal.presentation.fullScreen = false;
envelope.capabilities = compileCompositionDocument(envelope.document, { tileInkDefault: false }).capabilities;
const refusal = shippedIssue(shippedCapabilities(root), envelope.capabilities);
const family = 'surface-ground-';
const entries = [];
function write(name: string, note: string, publication: typeof envelope, issue?: { code: string; pointer: string }) {
  const placed = placeCase(`${family}${name}`, note, issue ? 'reject' : 'accept', refusal, issue);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(publication)}\n`);
  return placed.entry;
}
entries.push(write('literal',
  'A modal-root Weather atmosphere binds to the existing generic operand and requires the surface-ground target capability.',
  envelope));
const ground = '/document/modals/0/layout/ground';
for (const [field, value] of [['appearance', 'system'], ['adaptive', true], ['fullScreen', true]] as const) {
  const bad = structuredClone(envelope);
  bad.document.modals[0].presentation[field] = value;
  entries.push(write(`${field.toLowerCase()}`, `The sheet atmosphere refuses the incompatible presentation field ${field}.`,
    bad, { code: 'invalid_combination', pointer: ground }));
}
for (const [name, source, code] of [
  ['missing', 'source-absent', 'invalid_reference'],
  ['existing', 'source-weather-ground', 'invalid_reference'],
] as const) {
  const bad = structuredClone(envelope);
  bad.document.modals[0].layout.ground.preset = { type: 'read', from: { type: 'source', sourceId: source, path: ['state'] }, as: 'string', missing: 'unavailable' };
  if (name === 'existing') { bad.document.modals[0].layout.ground.preset = { type: 'read', from: { type: 'source', sourceId: source, path: ['state'] }, as: 'string', missing: 'unavailable' }; entries.push(write('operand', 'A generic source operand may drive a scene.', bad)); }
  else entries.push(write(name, `The sheet atmosphere refuses a ${name} source binding.`, bad, { code, pointer: `${ground}/preset/from/sourceId` }));
}
const page = structuredClone(envelope);
page.document.pages[0].layout.ground = modal.layout.ground;
entries.push(write('on-page', 'An ordinary page cannot author a Weather scene as its ground.',
  page, { code: 'unknown_variant', pointer: '/document/pages/0/layout/ground' }));
const level = structuredClone(envelope);
const { presentation: _presentation, ...surface } = structuredClone(modal);
level.document.levels = [{ ...surface, id: 'level-weather', components: [] }];
entries.push(write('on-level', 'A sheet level cannot author a Weather scene as its ground.',
  level, { code: 'unknown_variant', pointer: '/document/levels/0/layout/ground' }));

const invalid = structuredClone(envelope); invalid.document.modals[0].layout.ground.preset = { type: 'literal', value: 'invalid' }; entries.push(write('unknown-preset', 'A literal scene preset must be in the closed list.', invalid, { code: 'invalid_value', pointer: `${ground}/preset/value` }));
const numeric = structuredClone(envelope); numeric.document.modals[0].layout.ground.preset = { type: 'literal', value: 1 }; entries.push(write('number-operand', 'A scene preset must be text.', numeric, { code: 'binding_type', pointer: `${ground}/preset` }));
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const next = new Set(entries.map(entry => entry.file));
for (const { file } of index.cases) {
  if (/^(accept|reject)\/(pending-)?surface-ground-/.test(file) && !next.has(file)) unlinkSync(path.join(root, file));
}
index.cases = index.cases.filter((item: { file: string }) => !/^(?:accept|reject)\/(?:pending-)?surface-ground-/.test(item.file));
index.cases.push(...entries);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
