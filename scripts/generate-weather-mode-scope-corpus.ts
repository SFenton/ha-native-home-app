import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const valid = JSON.parse(readFileSync(path.join(root, 'accept/family-sheet-fit.json'), 'utf8'));
valid.document.modals[0].presentation.weatherModeScope = 'presentation';
valid.capabilities = compileCompositionDocument(valid.document, { tileInkDefault: false }).capabilities;
const refusal = shippedIssue(shippedCapabilities(root), valid.capabilities);

const family = 'weather-mode-scope-';
const entries = [];
function firstIssue(document: unknown): { code: string; pointer: string } | undefined {
  try { compileCompositionDocument(document); return undefined; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [issue] = error.issues;
    return issue && { code: issue.code, pointer: issue.pointer };
  }
}
function write(name: string, note: string, publication: typeof valid, issue?: { code: string; pointer: string }) {
  const placed = placeCase(`${family}${name}`, note, issue ? 'reject' : 'accept', refusal, issue);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(publication)}\n`);
  return placed.entry;
}

entries.push(write('presentation',
  'A modal opts into one Weather mode selection per source for each sheet presentation.', valid));
const badValue = structuredClone(valid);
badValue.document.modals[0].presentation.weatherModeScope = 'source';
entries.push(write('other-value', 'The presentation scope accepts only the literal presentation.',
  badValue, firstIssue(badValue.document)));
const onPage = structuredClone(valid);
delete onPage.document.modals[0].presentation.weatherModeScope;
onPage.document.pages[0].weatherModeScope = 'presentation';
entries.push(write('on-page', 'Weather mode scope belongs to a modal presentation, never a page.',
  onPage, firstIssue(onPage.document)));

const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const next = new Set(entries.map(entry => entry.file));
for (const { file } of index.cases) {
  if (/^reject\/pending-weather-mode-scope-/.test(file) && !next.has(file)) unlinkSync(path.join(root, file));
}
index.cases = index.cases.filter((item: { file: string }) => !/^(?:accept|reject)\/(?:pending-)?weather-mode-scope-/.test(item.file));
index.cases.push(...entries);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
