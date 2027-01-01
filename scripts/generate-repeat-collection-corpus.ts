import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { w08Story } from '../src/preview2/fixtures/w08-story';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { compositionAssetManifestHash, decodeCompositionPublication } from '../server/composition';
import { CompositionValidationError } from '../src/shared/composition/json';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../src/shared/composition/schema';
import { runActionEvaluation, type ActionEvaluationCase } from './action-engine-evaluation-runner';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const write = (name: string, value: unknown) => writeFileSync(path.join(root, name), `${JSON.stringify(value, null, 2)}\n`);
const digest = (copy: any) => { copy.assetManifestSha256 = compositionAssetManifestHash(copy.document.assets); };
const index = read('index.json'), previous = new Set<string>(), names = ['list', 'grid', 'carousel', 'sections', 'search', 'key', 'inline-limit', 'mixed-page', 'no-match', 'header', 'header-placeholder', 'load-more', 'limit-500', 'inline-load-more-default', 'list-plain', 'list-cards', 'grid-columns', 'grid-aspect', 'carousel-item', 'carousel-multi-row', 'carousel-dots', 'sections-declared', 'sections-empty', 'section-count', 'filters', 'sort', 'saved-bound', 'saved-unbound'];
index.cases = index.cases.filter((entry: { file: string }) => !entry.file.startsWith('accept/repeat-collection-') && !entry.file.startsWith('reject/repeat-collection-'));
const fixture = read('accept/fixture-composition-first-slice.json');
for (const name of names) {
  const copy = structuredClone(fixture), story = w08Story().document;
  copy.document = story; copy.document.pages = name === 'grid' || name.startsWith('grid-') ? [story.pages[1]] : name === 'carousel' || name.startsWith('carousel-') ? [story.pages[2]] : [story.pages[0]];
  copy.document.navigation.initialPageId = copy.document.pages[0].id;
  const repeat = copy.document.pages[0].components[0];
  if (name === 'inline-limit') { repeat.props.limit = 100; repeat.props.loadMore = { trigger: 'button' }; }
  if (name === 'inline-load-more-default') { delete repeat.props.limit; repeat.props.loadMore = { trigger: 'button' }; const other = { ...repeat.props }; delete other.loadMore; copy.document.pages[0].components.push({ ...repeat, id: 'other', children: [{ ...repeat.children[0], id: 'other-cell' }], props: other }); }
  if (name === 'list-plain') repeat.props.list = { style: 'plain', separators: false };
  if (name === 'list-cards') repeat.props.list = { style: 'cards' };
  if (name === 'grid-columns') repeat.props.grid = { ...repeat.props.grid, minColumns: 2 };
  if (name === 'grid-aspect') repeat.props.grid = { ...repeat.props.grid, itemAspectRatio: 1.5 };
  if (name === 'carousel-item') repeat.props.carousel.snap = 'item';
  if (name === 'carousel-multi-row') { repeat.props.carousel.rows = 2; repeat.props.carousel.regularRows = 3; }
  if (name === 'carousel-dots') repeat.props.carousel.indicator = 'dots';
  if (name === 'sections-declared' || name === 'sections-empty') { repeat.props.sections.order = { type: 'declared' }; repeat.props.sections.values = [{ key: 'Alpha', title: 'Alpha' }]; if (name === 'sections-empty') repeat.props.sections.showEmpty = true; }
  if (name === 'section-count') { repeat.props.sections.header = true; delete repeat.props.sections.showCount; repeat.children.push({ ...repeat.children[0], id: 'header', props: { ...repeat.children[0].props, primary: { type: 'expr', value: { type: 'count', of: [{ test: { type: 'compare', op: 'eq', left: { type: 'section', field: 'count' }, right: { type: 'literal', value: 1 } } }] } }, secondary: { type: 'literal', value: '' } } }); }
  if (name === 'filters' || name === 'sort') { copy.document.localState.push({ id: 'choice', type: 'choice', initial: 'first', options: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }] }); if (name === 'filters') repeat.props.filters = [{ stateId: 'choice', label: 'Filter' }]; else repeat.props.sort = { stateId: 'choice', label: 'Sort', orders: [{ option: 'first', keys: [{ value: { type: 'item', path: ['title'] }, kind: 'text', direction: 'ascending' }] }] }; }
  if (name === 'saved-bound' || name === 'saved-unbound') { copy.document.componentLibrary = [{ id: 'saved', name: 'Saved', node: { ...repeat, id: 'saved-repeat', children: [{ ...repeat.children[0], id: 'saved-cell' }] }, ...(name === 'saved-bound' ? { params: [{ name: 'search', kind: 'state-id', label: 'Search' }], bindings: [{ param: 'search', nodeId: 'saved-repeat', field: 'props/search/stateId' }] } : {}) }]; copy.document.pages[0].components = [{ id: 'ref', type: 'component-ref', layout: { span: 1 }, componentId: 'saved', ...(name === 'saved-bound' ? { args: { search: 'w08-search' } } : {}) }]; }
  if (name === 'limit-500') repeat.props.limit = 500;
  if (name === 'search') repeat.props.where = { type: 'compare', op: 'eq', left: { type: 'item', path: ['id'] }, right: { type: 'literal', value: 'row-0' } };
  if (name === 'header' || name === 'header-placeholder') { repeat.props.sections.header = true; delete repeat.props.sections.showCount; if (name === 'header-placeholder') repeat.props.placeholder = { count: 1 }; repeat.children = [repeat.children[0], ...(name === 'header-placeholder' ? [{ ...repeat.children[0], id: 'placeholder', props: { ...repeat.children[0].props, primary: { type: 'literal', value: 'Placeholder' }, secondary: { type: 'literal', value: '' } } }] : []), { ...repeat.children[0], id: 'header', title: 'Header', props: { ...repeat.children[0].props, primary: { type: 'expr', value: { type: 'section', field: 'count' } }, secondary: { type: 'literal', value: '' } } }]; }
  copy.capabilities = compileCompositionDocument(copy.document).capabilities;
  digest(copy);
  const file = `accept/repeat-collection-${name}.json`; previous.add(file); write(file, copy); index.cases.push({ file, outcome: 'accept', note: `Generic repeat collection ${name}.` });
}
for (const name of ['missing-key', 'wrong-axis', 'grid-missing', 'carousel-missing', 'cards-separators', 'section-in-item', 'control-missing', 'inline-over-hundred', 'legacy-layout-prop', 'record-set', 'paging', 'grid-axis', 'carousel-axis', 'grid-mismatch', 'carousel-mismatch', 'grid-columns', 'carousel-widths', 'carousel-item-rows', 'carousel-buttons', 'key-path', 'key-structure', 'swipe-grid', 'sections-carousel', 'swipe-empty', 'swipe-duplicate', 'sections-values', 'sections-duplicate', 'section-header-label', 'state-missing', 'state-wrong', 'sort-option', 'sort-reverse', 'no-match-alone', 'data-flow-section', 'swipe-modal', 'swipe-item', 'boolean-pipeline-key']) {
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
  if (name === 'legacy-layout-prop') delete repeat.props.layout;
  if (name === 'record-set') repeat.props.recordSet = 'weather-hourly';
  if (name === 'paging') repeat.props.paging = { compact: 1, regular: 2 };
  if (name === 'grid-axis' || name === 'grid-mismatch' || name === 'grid-columns' || name === 'swipe-grid') { repeat.props.layout = 'grid'; repeat.props.grid = { minItemWidth: 160, maxColumns: 2 }; if (name === 'grid-axis') repeat.props.axis = 'horizontal'; if (name === 'grid-mismatch') repeat.props.list = { style: 'plain' }; if (name === 'grid-columns') repeat.props.grid.minColumns = 3; if (name === 'swipe-grid') repeat.props.swipeActions = { leading: { actions: [{ id: 'x', label: 'X', symbol: { type: 'sf-symbol', name: 'checkmark.circle', rendering: 'canonical', unavailable: 'fallback' }, tone: 'neutral', action: { type: 'back' } }] } }; }
  if (name === 'carousel-axis' || name === 'carousel-mismatch' || name === 'carousel-widths' || name === 'carousel-item-rows' || name === 'carousel-buttons' || name === 'sections-carousel') { repeat.props.layout = 'horizontal-carousel'; repeat.props.axis = 'horizontal'; repeat.props.carousel = { minItemWidth: 160, maxItemWidth: 240, snap: 'page' }; if (name === 'carousel-axis') repeat.props.axis = 'vertical'; if (name === 'carousel-mismatch') repeat.props.list = { style: 'plain' }; if (name === 'carousel-widths') repeat.props.carousel.minItemWidth = 300; if (name === 'carousel-item-rows') { repeat.props.carousel.snap = 'item'; repeat.props.carousel.rows = 2; } if (name === 'carousel-buttons') repeat.props.carousel.previousLabel = 'Previous'; }
  if (name === 'key-path') repeat.props.key = ['missing'];
  if (name === 'key-structure') repeat.props.key = ['object'];
  if (name === 'key-structure') copy.document.dataSources[0].inputs.schema.of.fields.object = { shape: { kind: 'object', fields: { value: { shape: { kind: 'string' } } } } };
  if (name === 'swipe-empty') repeat.props.swipeActions = {};
  if (name === 'swipe-duplicate') { const action = { id: 'x', label: 'X', symbol: { type: 'sf-symbol', name: 'checkmark.circle', rendering: 'canonical', unavailable: 'fallback' }, tone: 'neutral', action: { type: 'back' } }; repeat.props.swipeActions = { leading: { actions: [action] }, trailing: { actions: [action] } }; }
  if (name === 'sections-values') repeat.props.sections.order = { type: 'declared' };
  if (name === 'sections-duplicate') { repeat.props.sections.order = { type: 'declared' }; repeat.props.sections.values = [{ key: 'A', title: 'A' }, { key: 'A', title: 'Again' }]; }
  if (name === 'section-header-label') { repeat.props.sections.header = true; repeat.props.sections.label = { type: 'literal', value: 'Header' }; }
  if (name === 'state-missing') repeat.props.search.stateId = 'missing';
  if (name === 'state-wrong') { copy.document.localState = [{ id: 'w08-search', type: 'boolean', initial: false }]; }
  if (name === 'sort-option' || name === 'sort-reverse') { copy.document.localState.push({ id: 'sort', type: 'choice', initial: 'a', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }); repeat.props.sort = { stateId: 'sort', label: 'Sort', ...(name === 'sort-option' ? { orders: [{ option: 'missing', keys: [{ value: { type: 'item', path: ['title'] }, kind: 'text', direction: 'ascending' }] }] } : { reverse: { stateId: 'w08-search', label: 'Reverse' } }) }; }
  if (name === 'no-match-alone') { delete repeat.props.search; delete repeat.props.filters; delete repeat.props.sort; repeat.props.noMatchText = 'None'; }
  if (name === 'data-flow-section') copy.document.dataSources[0].inputs.steps[0] = { id: 'w08-get', op: 'get', path: ['records'] };
  if (name === 'swipe-modal' || name === 'swipe-item' || name === 'boolean-pipeline-key') { const action = name === 'swipe-modal' ? { type: 'present', modalId: 'missing', arguments: {}, ifPresented: 'reject' } : name === 'swipe-item' ? { type: 'call-service', domain: 'demo', service: 'run', data: { type: 'object', fields: { value: { type: 'item', path: ['missing'] } } } } : { type: 'call-service', domain: 'demo', service: 'run', optimistic: [{ target: { type: 'pipeline-item', sourceId: 'w08-flow', key: { field: 'checked', value: { type: 'item', path: ['id'] } } }, op: 'remove' }] }; repeat.props.swipeActions = { leading: { actions: [{ id: 'x', label: 'X', symbol: { type: 'sf-symbol', name: 'checkmark.circle', rendering: 'canonical', unavailable: 'fallback' }, tone: 'neutral', action }] } }; if (name === 'boolean-pipeline-key') { repeat.props.key = ['checked']; copy.document.dataSources[0].inputs.request.paging.identity = ['checked']; } }
  if (name === 'data-flow-section') copy.document.dataSources[0].inputs.parameters = [{ name: 'section', type: 'string', value: { type: 'section', field: 'key' } }];
  try { copy.capabilities = compileCompositionDocument(copy.document).capabilities; } catch { /* retain fixture capabilities */ }
  digest(copy);
  try { decodeCompositionPublication(Buffer.from(JSON.stringify(copy))); throw new Error(`Expected refusal: ${name}`); } catch (error) { if (!(error instanceof CompositionValidationError)) throw error; const issue = error.issues[0]; const file = `reject/repeat-collection-${name}.json`; previous.add(file); write(file, copy); index.cases.push({ file, outcome: 'reject', issue, note: `Generic repeat collection ${name}.` }); }
}
for (const name of ['nfc', 'number', 'nulls-last', 'declared-empty', 'duplicate', 'active-search', 'active-filter', 'sort-only', 'empty-search', 'first-seen', 'declared-order', 'key-order', 'key-descending', 'null-bucket', 'section-count', 'section-index', 'section-label', 'stable-sort', 'reverse', 'missing-key', 'invalid-key', 'boolean-key', 'nested-key', 'cap', 'uncapped', 'where-unknown', 'where-yes', 'filter-active', 'filter-initial', 'search-trim', 'search-empty', 'duplicate-position', 'duplicate-latest', 'no-sections', 'grouped']) {
  const props = { ...w08Story().document.pages[0].components[0].props, layout: 'list', key: ['id'] } as RepeatProps;
  const rows = name === 'nfc' ? [{ id: 'e\u0301', title: 'old' }, { id: 'é', title: 'new' }] : name === 'number' ? [{ id: 1 }, { id: '1' }] : name === 'nulls-last' ? [{ id: 'a' }, { id: 'b', group: 'Beta' }] : name === 'declared-empty' ? [] : [{ id: 'a', title: 'old' }, { id: 'a', title: 'new' }];
  if (name === 'declared-empty') props.sections = { by: { type: 'item', path: ['group'] }, order: { type: 'declared' }, values: [{ key: 'A', title: 'A' }], showEmpty: true };
  if (['active-search', 'empty-search', 'search-trim', 'search-empty', 'sort-only', 'no-sections', 'grouped'].includes(name)) { delete props.sections; props.search = { stateId: 'search', placeholder: 'Search' }; if (name === 'sort-only') props.sort = { stateId: 'sort', label: 'Sort' }; }
  if (['active-filter', 'filter-active', 'filter-initial'].includes(name)) { delete props.sections; props.filters = [{ stateId: 'filter', label: 'Filter' }]; }
  if (name === 'stable-sort' || name === 'reverse' || name === 'key-descending') props.order = [{ value: { type: 'item', path: ['title'] }, kind: 'text', direction: name === 'key-descending' ? 'descending' : 'ascending' }];
  if (name === 'missing-key' || name === 'invalid-key' || name === 'boolean-key' || name === 'nested-key') { if (name === 'nested-key') props.key = ['meta', 'id']; rows.splice(0, rows.length, { id: null }, { id: [] }, { id: true }, { meta: { id: 'nested' } }); }
  if (name === 'cap' || name === 'uncapped') props.limit = name === 'cap' ? 1 : 500;
  if (name === 'where-unknown' || name === 'where-yes') props.where = { type: 'compare', op: 'eq', left: { type: 'item', path: ['missing'] }, right: { type: 'literal', value: name === 'where-yes' ? null : 'x' } };
  if (name === 'section-count' || name === 'section-index' || name === 'section-label') { props.sections = { by: { type: 'item', path: ['group'] }, order: { type: 'first-seen' }, ...(name === 'section-label' ? { label: { type: 'format', pattern: 'Section {n}', args: { n: { type: 'section', field: 'index' } } } } : {}) }; rows.splice(0, rows.length, { id: 'a', group: 'A' }, { id: 'b', group: 'A' }); }
  const local = name === 'active-search' || name === 'empty-search' || name === 'search-empty' ? { search: 'query' } : name === 'search-trim' ? { search: '  ' } : name === 'active-filter' || name === 'filter-active' ? { filter: true } : name === 'filter-initial' ? { filter: false } : {};
  const expected = evaluateRepeatCollection(props, rows, { read: () => ({ status: 'unavailable' }), localState: local }, { initial: { filter: false }, phase: 'ready' });
  write(`evaluation/repeat-collection-${name}.json`, { name, props, rows, stateValues: local, expected });
}
index.cases = index.cases.filter((entry: { file: string }, at: number, all: { file: string }[]) => !entry.file.startsWith('accept/repeat-collection-') && !entry.file.startsWith('reject/repeat-collection-') || previous.has(entry.file) && all.findIndex(other => other.file === entry.file) === at);
index.cases.sort((a: { file: string }, b: { file: string }) => {
  const ours = (file: string) => /^(accept|reject)\/repeat-collection-/.test(file);
  return ours(a.file) === ours(b.file) ? 0 : ours(a.file) ? 1 : -1;
});
write('index.json', index);
const capabilities = read('capabilities.json') as string[]; if (!capabilities.includes('sh.repeat-collection@1')) capabilities.push('sh.repeat-collection@1'); write('capabilities.json', capabilities.sort());
const literal = (value: string | number | boolean) => ({ type: 'literal' as const, value });
const optimistic = { target: { type: 'pipeline-item' as const, sourceId: 'pipeline', key: { field: 'id', value: literal('one') } }, op: 'remove' as const, clearOn: 'confirmation' as const, revertMs: 1000 };
const call = (id: string, layer = false) => ({ type: 'call-service' as const, id, domain: 'demo', service: id, ...(layer ? { optimistic: [optimistic] } : {}) });
for (const name of ['release-active', 'revert-settled', 'append-keeps-layer', 'failed-show-restores', 'restore-position', 'undo-after-refresh', 'cancelled', 'timeout', 'owners']) {
  const subject = { kind: 'sequence', steps: [call('first', true)], undo: { message: literal('Changed'), durationMs: 30000, action: { steps: [call('undo')] } }, site: 'tile', observeProjected: true, initial: { rows: [{ id: 'one', text: 'one' }, { id: 'two', text: 'two' }] } };
  const events: ActionEvaluationCase['events'] = [{ start: true }, { settle: 'first' }];
  if (name === 'release-active') events.push({ tick: 60000 });
  if (name === 'revert-settled') events.push({ publish: { source: 'pipeline', rows: [{ id: 'two', text: 'two' }] } }, { tick: 2000 });
  if (name === 'append-keeps-layer') events.push({ publish: { source: 'pipeline', rows: [{ id: 'two', text: 'two' }], change: 'append', complete: false } });
  if (name === 'failed-show-restores') { subject.steps = [{ type: 'show', optimistic: [optimistic] }, call('first')]; events.splice(1, 1, { settle: 'first', error: 'rejected' }); }
  if (name === 'restore-position' || name === 'undo-after-refresh') { events.push({ publish: { source: 'pipeline', rows: [{ id: 'two', text: 'two' }] } }, { undo: true }, { settle: 'undo' }); }
  if (name === 'cancelled') { subject.steps.push({ type: 'confirm', id: 'confirm', style: 'alert', title: 'Continue', confirmLabel: 'Continue', cancelLabel: 'Cancel', destructive: false }); events.push({ confirm: false }); }
  if (name === 'timeout') events.push({ tick: 1001 });
  if (name === 'owners') { subject.steps = [{ type: 'call-service', id: 'outer', domain: 'demo', service: 'outer', onSuccess: [call('first', true)] }]; events.splice(0, events.length, { start: true }, { settle: 'outer' }, { settle: 'first' }); }
  const entry: ActionEvaluationCase = { format: 1, name: `action-engine-${name === 'failed-show-restores' || name === 'append-keeps-layer' ? 'optimistic' : 'undo'}-pipeline-${name}`, subject, events, expected: { state: 'succeeded' } };
  entry.expected = await runActionEvaluation(entry);
  write(`evaluation/${entry.name}.json`, entry);
}
