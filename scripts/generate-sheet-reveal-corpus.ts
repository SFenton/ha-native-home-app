import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const publication = JSON.parse(readFileSync(path.join(root, 'accept/family-sheet-fit.json'), 'utf8'));
const sheet = publication.document.modals[0].presentation;
const fitted = sheet.height;
sheet.height = { type: 'full' };
sheet.reveal = 'grouped';
publication.capabilities = compileCompositionDocument(publication.document, { tileInkDefault: false }).capabilities;
const refusal = shippedIssue(shippedCapabilities(root), publication.capabilities);
const cases = [
  ['grouped', 'A full-height sheet asks for one reveal of its root content.', {}],
  ['fitted', 'A fitted sheet does not reserve enough height for an arc.', { height: fitted }],
  ['adaptive', 'A sheet that can become a pane cannot request a grouped reveal.', { adaptive: true }],
  ['fullscreen', 'A full-screen modal cannot request a sheet reveal.', { fullScreen: true }],
] as const;
const placements = cases.map(([name, note, patch]) => {
  const candidate = structuredClone(publication);
  Object.assign(candidate.document.modals[0].presentation, patch);
  let issue: { code: string; pointer: string } | undefined;
  try { compileCompositionDocument(candidate.document); }
  catch (error) {
    if (!(error instanceof CompositionValidationError) || !error.issues[0]) throw error;
    const [{ code, pointer }] = error.issues;
    issue = { code, pointer };
  }
  const placed = placeCase(`sheet-reveal-${name}`, note, issue ? 'reject' : 'accept', refusal, issue);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(candidate)}\n`);
  return placed;
});
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
index.cases = index.cases.filter(({ file }: { file: string }) => {
  if (!/^(?:accept|reject)\/(?:pending-)?sheet-reveal-/.test(file)) return true;
  if (!placements.some(placed => placed.file === file)) rmSync(path.join(root, file));
  return false;
});
index.cases.push(...placements.map(placed => placed.entry));
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
