import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const valid = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
valid.document.pages[2].components = [{
  id: 'entry-editor', title: 'Editor', type: 'form', layout: { span: 1 },
  props: {
    providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
    fields: [
      { key: 'entry-name', label: 'Name', control: 'text' },
      { key: 'entry-enabled', label: 'Enabled', control: 'toggle' },
    ],
    presentation: {
      initialFocus: 'entry-name',
      sectionHeader: 'Entry',
      sectionFooter: 'Changes use the form provider.',
      subtitle: 'Edit one entry.',
      submitOnReturn: true,
    },
  },
  success: { type: 'back' },
}];
valid.capabilities = compileCompositionDocument(valid.document, {
  tileInkDefault: valid.capabilities.includes('sh.tile-ink-default@1'),
}).capabilities;
const refusal = shippedIssue(shippedCapabilities(root), valid.capabilities);

const family = 'form-presentation-';
function firstIssue(document: unknown): { code: string; pointer: string } | undefined {
  try { compileCompositionDocument(document, { tileInkDefault: valid.capabilities.includes('sh.tile-ink-default@1') }); return undefined; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [issue] = error.issues;
    return issue && { code: issue.code, pointer: issue.pointer };
  }
}
function write(name: string, note: string, publication: typeof valid, studioIssue?: { code: string; pointer: string }) {
  const placed = placeCase(`${family}${name}`, note, studioIssue ? 'reject' : 'accept', refusal, studioIssue);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(publication)}\n`);
  return placed.entry;
}
const entries = [
  write('all', 'A generic form authors initial focus, section copy, subtitle and normal Return save together.', valid),
];
const changed = (change: (copy: any) => void) => {
  const copy = structuredClone(valid);
  change(copy);
  return copy;
};
const reject = (name: string, note: string, copy: typeof valid) => {
  const issue = firstIssue(copy.document);
  if (!issue) throw new Error(`${name} must be rejected by Studio`);
  entries.push(write(name, note, copy, issue));
};

reject('empty', 'A form presentation states at least one setting.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation = {}; }));
reject('focus-missing', 'Initial focus names an authored form field.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation.initialFocus = 'missing-field'; }));
reject('focus-non-text', 'Initial focus names an authored text field, not another control.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation.initialFocus = 'entry-enabled'; }));
reject('submit-without-focus', 'Save on Return requires an initial focus field.',
  changed(copy => { delete copy.document.pages[2].components[0].props.presentation.initialFocus; }));
reject('submit-selection-only', 'Save on Return requires normal saving, not a selection-only form.',
  changed(copy => { copy.document.pages[2].components[0].props.selectionOnly = true; }));
reject('footer-byte-limit', 'A presentation footer is at most 500 UTF-8 bytes.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation.sectionFooter = 'é'.repeat(251); }));
reject('blank-title', 'Presentation titles use the existing nonblank title schema.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation.sectionHeader = '  '; }));
reject('unknown-setting', 'Form presentation is a strict object.',
  changed(copy => { copy.document.pages[2].components[0].props.presentation.headerStyle = 'large'; }));

const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const next = new Set(entries.map(entry => entry.file));
for (const { file } of index.cases) {
  if (/^reject\/pending-form-presentation-/.test(file) && !next.has(file)) unlinkSync(path.join(root, file));
}
index.cases = index.cases.filter((item: { file: string }) => !/^(?:accept|reject)\/(?:pending-)?form-presentation-/.test(item.file));
index.cases.push(...entries);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
