import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { w08Story } from '../src/preview2/fixtures/w08-story';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { compositionAssetManifestHash, decodeCompositionPublication } from '../server/composition';
import { CompositionValidationError } from '../src/shared/composition/json';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const write = (name: string, value: unknown) => writeFileSync(path.join(root, name), `${JSON.stringify(value, null, 2)}\n`);
const digest = (copy: any) => { copy.assetManifestSha256 = compositionAssetManifestHash(copy.document.assets); };
const index = read('index.json'), previous = new Set<string>(), names = ['list', 'grid', 'carousel', 'sections', 'search', 'key', 'inline-limit', 'mixed-page', 'no-match', 'header', 'header-placeholder', 'load-more', 'limit-500'];
index.cases = index.cases.filter((entry: { file: string }) => !entry.file.startsWith('accept/repeat-collection-') && !entry.file.startsWith('reject/repeat-collection-'));
const fixture = read('accept/fixture-composition-first-slice.json');
for (const name of names) {
  const copy = structuredClone(fixture), story = w08Story().document;
  copy.document = story; copy.document.pages = name === 'grid' ? [story.pages[1]] : name === 'carousel' ? [story.pages[2]] : [story.pages[0]];
  copy.document.navigation.initialPageId = copy.document.pages[0].id;
  const repeat = copy.document.pages[0].components[0];
  if (name === 'inline-limit') { repeat.props.limit = 100; repeat.props.loadMore = { trigger: 'button' }; }
  if (name === 'limit-500') repeat.props.limit = 500;
  if (name === 'search') repeat.props.where = { type: 'compare', op: 'eq', left: { type: 'item', path: ['id'] }, right: { type: 'literal', value: 'row-0' } };
  if (name === 'header' || name === 'header-placeholder') { repeat.props.sections.header = true; delete repeat.props.sections.showCount; if (name === 'header-placeholder') repeat.props.placeholder = { count: 1 }; repeat.children = [repeat.children[0], ...(name === 'header-placeholder' ? [{ ...repeat.children[0], id: 'placeholder', props: { ...repeat.children[0].props, primary: { type: 'literal', value: 'Placeholder' }, secondary: { type: 'literal', value: '' } } }] : []), { ...repeat.children[0], id: 'header', title: 'Header', props: { ...repeat.children[0].props, primary: { type: 'expr', value: { type: 'section', field: 'count' } }, secondary: { type: 'literal', value: '' } } }]; }
  copy.capabilities = compileCompositionDocument(copy.document).capabilities;
  digest(copy);
  const file = `accept/repeat-collection-${name}.json`; previous.add(file); write(file, copy); index.cases.push({ file, outcome: 'accept', note: `Generic repeat collection ${name}.` });
}
for (const name of ['missing-key', 'wrong-axis', 'grid-missing', 'carousel-missing', 'cards-separators', 'section-in-item', 'control-missing', 'inline-over-hundred']) {
  const copy = structuredClone(fixture), story = w08Story().document; copy.document = story; copy.document.pages = [story.pages[0]]; copy.document.navigation.initialPageId = story.pages[0].id;
  const repeat = copy.document.pages[0].components[0];
  if (name === 'missing-key') delete repeat.props.key;
  if (name === 'wrong-axis') repeat.props.axis = 'horizontal';
  if (name === 'grid-missing') { repeat.props.layout = 'grid'; delete repeat.props.grid; }
  if (name === 'carousel-missing') { repeat.props.layout = 'horizontal-carousel'; delete repeat.props.carousel; }
  if (name === 'cards-separators') repeat.props.list = { style: 'cards', separators: true };
  if (name === 'section-in-item') repeat.children[0].props.primary.value = { type: 'section', field: 'count' };
  if (name === 'control-missing') delete repeat.props.noMatchText;
  if (name === 'inline-over-hundred') { repeat.props.limit = 101; copy.document.pages[0].components.push({ ...repeat, id: 'other', children: [{ ...repeat.children[0], id: 'other-cell' }], props: { ...repeat.props, limit: 100 } }); }
  try { copy.capabilities = compileCompositionDocument(copy.document).capabilities; } catch { /* retain fixture capabilities */ }
  digest(copy);
  try { decodeCompositionPublication(Buffer.from(JSON.stringify(copy))); throw new Error(`Expected refusal: ${name}`); } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; const issue = error.issues[0]; const file = `reject/repeat-collection-${name}.json`; previous.add(file); write(file, copy); index.cases.push({ file, outcome: 'reject', issue, note: `Generic repeat collection ${name}.` }); }
}
for (const name of ['nfc', 'number', 'nulls-last', 'declared-empty', 'duplicate']) {
  const props = { ...w08Story().document.pages[0].components[0].props, layout: 'list', key: ['id'] } as RepeatProps;
  const rows = name === 'nfc' ? [{ id: 'e\u0301', title: 'old' }, { id: 'é', title: 'new' }] : name === 'number' ? [{ id: 1 }, { id: '1' }] : name === 'nulls-last' ? [{ id: 'a' }, { id: 'b', group: 'Beta' }] : name === 'declared-empty' ? [] : [{ id: 'a', title: 'old' }, { id: 'a', title: 'new' }];
  if (name === 'declared-empty') props.sections = { by: { type: 'item', path: ['group'] }, order: { type: 'declared' }, values: [{ key: 'A', title: 'A' }], showEmpty: true };
  const expected = evaluateRepeatCollection(props, rows, { read: () => ({ status: 'unavailable' }) });
  write(`evaluation/repeat-collection-${name}.json`, { name, props, rows, expected });
}
index.cases = index.cases.filter((entry: { file: string }, at: number, all: { file: string }[]) => !entry.file.startsWith('accept/repeat-collection-') && !entry.file.startsWith('reject/repeat-collection-') || previous.has(entry.file) && all.findIndex(other => other.file === entry.file) === at);
index.cases.sort((a: { file: string }, b: { file: string }) => {
  const ours = (file: string) => /^(accept|reject)\/repeat-collection-/.test(file);
  return ours(a.file) === ours(b.file) ? 0 : ours(a.file) ? 1 : -1;
});
write('index.json', index);
const capabilities = read('capabilities.json') as string[]; if (!capabilities.includes('sh.repeat-collection@1')) capabilities.push('sh.repeat-collection@1'); write('capabilities.json', capabilities.sort());
