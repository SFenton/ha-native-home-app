import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';
import { formFlowSpecFirstIssues as specFirstIssues } from './form-flow-corpus-expectations';
import { createFlowSession, FlowCallError, type ExitDecision, type FlowHost, type FlowSnapshot } from '../src/shared/composition/form-flow-engine';
import type { Environment } from '../src/shared/composition/evaluator';
import type { Json } from '../src/shared/types';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
type J = Record<string, any>;
const fixture = () => JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8')) as J;
const L = (value: unknown) => ({ type: 'literal', value });
const D = (key: string, as = 'string') => ({ type: 'read', from: { type: 'draft', key }, as, missing: 'unavailable' });
const R = (operation: string, segments: string[], as = 'string') => ({ type: 'read', from: { type: 'result', operation, path: segments }, as, missing: 'unavailable' });
const exists = (value: unknown) => ({ type: 'exists', value });
const compare = (left: unknown, right: unknown, op = 'eq') => ({ type: 'compare', op, left, right });
const all = (...of: unknown[]) => ({ type: 'all', of });
const any = (...of: unknown[]) => ({ type: 'any', of });
const not = (of: unknown) => ({ type: 'not', of });
const touched = (key: string) => ({ type: 'touched', key });
const operationState = (id: string, ...is: string[]) => ({ type: 'operation', id, is });
const set = (key: string, value: unknown) => ({ type: 'set', key, value: { type: 'operand', value } });
const fire = (id: string, mode = 'blocking') => ({
  id, kind: 'fire', service: `script.form_flow_fixture_${id}`, data: [{ key: 'title', value: D('title') }],
  timeoutSeconds: 5, mode, failureText: L(`Unable to ${id}.`),
});
const step = (id: string, terminal: unknown) => ({
  id,
  groups: [{ id: 'main', fields: [
    { key: 'title', label: 'Title', control: 'text' },
  ] }],
  primary: { label: L('Continue'), do: [terminal] },
});
const minimalFlow = () => ({
  draft: [{ key: 'title', kind: 'text' }],
  steps: [step('details', { type: 'submit' })],
  operations: [fire('save')],
  submit: { operation: 'save', done: { mode: 'dismiss', title: L('Done') } },
});
const legacyProps = () => ({
  providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
  fields: [{ key: 'title', label: 'Title', control: 'text' }, { key: 'done', label: 'Done', control: 'toggle' }],
});
const envelope = (flow: J = minimalFlow()) => {
  const copy = fixture();
  copy.document.pages[2].components = [{
    id: 'form-flow-fixture', title: 'Flow', type: 'form', layout: { span: 1 },
    props: { flow }, success: { type: 'back' },
  }];
  return copy;
};
const capabilities = (copy: J) => compileCompositionDocument(copy.document, {
  tileInkDefault: copy.capabilities.includes('sh.tile-ink-default@1'),
}).capabilities;
const pendingBase = envelope();
const baseCapabilities = capabilities(pendingBase);
const flowRoot = '/document/pages/2/components/0/props/flow';
const pointer = (suffix = '') => `${flowRoot}${suffix}`;
const issue = (code: string, at: string) => ({ code, pointer: at });

function firstIssue(copy: J, publication = false): { code: string; pointer: string } {
  try {
    if (publication) decodeCompositionPublication(Buffer.from(JSON.stringify(copy)));
    else compileCompositionDocument(copy.document, { tileInkDefault: copy.capabilities.includes('sh.tile-ink-default@1') });
    throw new Error('Expected Studio to reject the case.');
  } catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    const [first] = error.issues;
    return issue(first.code, first.pointer);
  }
}
const entries: J[] = [];
function accept(name: string, note: string, flow: J, prepare?: (copy: J) => void) {
  const copy = envelope(flow);
  prepare?.(copy);
  copy.capabilities = capabilities(copy);
  const placed = placeCase(name, note, 'accept', shippedIssue(shippedCapabilities(root), copy.capabilities), undefined);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(copy)}\n`);
  entries.push(placed.entry);
}
function reject(name: string, note: string, mutate: (copy: J) => void, expected: J, publication = false) {
  const copy = envelope();
  copy.capabilities = [...baseCapabilities];
  mutate(copy);
  const found = firstIssue(copy, publication);
  if (JSON.stringify(found) !== JSON.stringify(expected))
    throw new Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(found)}`);
  const spec = specFirstIssues[name];
  if (spec === undefined || JSON.stringify(spec) !== JSON.stringify(expected))
    throw new Error(`${name}: corpus expectation disagrees with the independently transcribed §2.1 table`);
  const refusal = shippedIssue(shippedCapabilities(root), copy.capabilities);
  // This manifest-mismatch case is not a pending-capability case: no shipped refusal means it carries neither pending nor studioIssue metadata.
  if (name === 'form-flow-capability-missing' && refusal !== undefined)
    throw new Error('form-flow-capability-missing must remain an ordinary manifest reject');
  const placed = placeCase(name, note, 'reject', refusal, found);
  writeFileSync(path.join(root, placed.file), `${JSON.stringify(copy)}\n`);
  entries.push(placed.entry);
}
const node = (copy: J): J => copy.document.pages[2].components[0];
const flow = (copy: J): J => node(copy).props.flow;
const changed = (change: (value: J) => void) => (copy: J) => { change(flow(copy)); };
const op = (copy: J, index = 0): J => flow(copy).operations[index];
const field = (copy: J, stepIndex = 0, groupIndex = 0, fieldIndex = 0): J => flow(copy).steps[stepIndex].groups[groupIndex].fields[fieldIndex];
const addOperation = (copy: J, id: string) => { flow(copy).operations.push(fire(id)); return op(copy, flow(copy).operations.length - 1); };
const addStep = (value: J, id: string, terminal: unknown = { type: 'submit' }) => { value.steps.push(step(id, terminal)); return value.steps.at(-1); };
const terminal = (type: string) => ({ type });
const inventoryProvider = (copy: J, providerId: string, index: number) => {
  copy.document.pages[0].components.push({
    id: `inventory-${index}`, title: 'Inventory', type: 'collection', layout: { span: 1 },
    props: { providerId, template: 'inventory', loadingText: 'Loading', emptyText: 'Empty' },
  });
};
const inventoryProviders = (ids: string[]) => (copy: J) => ids.forEach((id, index) => inventoryProvider(copy, id, index));

accept('form-flow-minimal', 'A one-step text form runs one fire operation as its submit.', minimalFlow());

const B = (key: string) => compare(D(key, 'boolean'), L(true));
const BR = (operation: string, key: string) => compare(R(operation, [key], 'boolean'), L(true));
const choice = (cases: { when: unknown; then: unknown }[], otherwise: unknown) => ({ type: 'choose', cases, otherwise });
const format = (pattern: string, args: Record<string, unknown>) => ({ type: 'format', pattern, args });
const location = (values: Record<string, string>) => ({ type: 'map', of: D('location'),
  cases: Object.entries(values).map(([equals, value]) => ({ equals, then: L(value) })), otherwise: L(values.altro) });
const locationTitles = location({ dispensa: 'Pantry', frigo: 'Fridge', freezer: 'Freezer', spice_rack: 'Spice Rack', cabinet: 'Cabinet', altro: 'Library' });
const locationPhrases = location({ dispensa: 'pantry', frigo: 'fridge', freezer: 'freezer', spice_rack: 'spice rack', cabinet: 'cabinet', altro: 'library' });
const expiryFound = all(any(BR('readExpiry', 'success'), BR('readExpiry', 'found')),
  any(exists(R('readExpiry', ['expiry_date'])), exists(R('readExpiry', ['date']))));
const addItem = minimalFlow();
addItem.unavailableText = "EverShelf isn't set up in Home Assistant.";
addItem.subtitle = format('{title} · Step {n} of {c}', {
  n: { type: 'step', part: 'number' }, c: { type: 'step', part: 'count' },
  title: { type: 'map', of: { type: 'step', part: 'id' }, cases: [
    { equals: 'barcode', then: choice([{ when: B('manual'), then: L('Enter Product Name') }], L('Scan Barcode')) },
    { equals: 'expiry', then: L('Expiration Date') },
  ], otherwise: L('Review Item') },
});
addItem.draft = [
  { key: 'barcode', kind: 'text', maxLength: 64 },
  { key: 'manual', kind: 'boolean', initial: L(false) },
  { key: 'name', kind: 'text', maxLength: 200 },
  { key: 'brand', kind: 'text', maxLength: 200 },
  { key: 'quantity', kind: 'number', initial: L(1), bounds: { min: 1, max: 999, step: 1 } },
  { key: 'expiryManual', kind: 'boolean', initial: L(false) },
  { key: 'hasExpiry', kind: 'boolean', initial: L(false) },
  { key: 'expiry', kind: 'date' },
  { key: 'prepared', kind: 'boolean', initial: L(false) },
  { key: 'productId', kind: 'number' },
  { key: 'location', kind: 'choice', initial: L('dispensa'), options: [
    { value: 'dispensa', label: 'Pantry' }, { value: 'frigo', label: 'Fridge' }, { value: 'freezer', label: 'Freezer' },
    { value: 'spice_rack', label: 'Spice Rack' }, { value: 'cabinet', label: 'Cabinet' }, { value: 'altro', label: 'Library' },
  ] },
];
addItem.operations = [
  { id: 'resolve', kind: 'response', service: 'evershelf.resolve_barcode', timeoutSeconds: 15, mode: 'blocking',
    busyText: L('Looking Up Product'), data: [{ key: 'barcode', value: D('barcode') }], failureText: L('Unable to resolve barcode.'),
    assign: [
      { key: 'name', policy: 'always', when: BR('resolve', 'found'), value: choice([
        { when: exists(R('resolve', ['product', 'name'])), then: R('resolve', ['product', 'name']) },
        { when: exists(R('resolve', ['product', 'product_name'])), then: R('resolve', ['product', 'product_name']) },
      ], R('resolve', ['product', 'title'])) },
      { key: 'brand', policy: 'always', when: BR('resolve', 'found'), value: choice([
        { when: exists(R('resolve', ['product', 'brand'])), then: R('resolve', ['product', 'brand']) },
      ], R('resolve', ['product', 'brands'])) },
      { key: 'prepared', policy: 'untouched', when: BR('resolve', 'found'), value: R('resolve', ['product', 'prepared_food'], 'boolean') },
      { key: 'productId', policy: 'always', when: BR('resolve', 'found'), value: R('resolve', ['product', 'id'], 'number') },
    ],
    status: [
      { when: all(BR('resolve', 'found'), exists(D('name'))), severity: 'info', text: format('Found {name}.', { name: D('name') }) },
      { severity: 'warning', text: format('No barcode match found for {code}.', { code: D('barcode') }) },
    ], then: ['prepare'] },
  { id: 'prepare', kind: 'response', service: 'evershelf.prepare_scanned_product', timeoutSeconds: 15, mode: 'background', reuse: 'same-input',
    blocksSubmit: true, when: exists(D('name')), data: [
      { pick: ['barcode', 'category', 'image_url', 'default_quantity', 'unit', 'notes', 'package_unit', 'nutriments'], from: { operation: 'resolve', path: ['product'] } },
      { key: 'barcode', value: D('barcode') }, { key: 'brand', value: D('brand') }, { key: 'name', value: D('name') },
      { key: 'prepared_food', value: D('prepared', 'boolean'), when: touched('prepared') },
      { key: 'product_id', value: D('productId', 'number') },
    ], failWhen: any(compare(R('prepare', ['success'], 'boolean'), L(false)), not(exists(R('prepare', ['id']))), not(exists(R('prepare', ['product_fingerprint'])))),
    failureText: choice([{ when: exists(R('prepare', ['message'])), then: R('prepare', ['message']) }], L("Couldn't save this product. Try again.")),
    assign: [
      { key: 'productId', policy: 'always', value: R('prepare', ['id'], 'number') },
      { key: 'prepared', policy: 'untouched', value: R('prepare', ['prepared_food'], 'boolean') },
    ], then: ['suggest'] },
  { id: 'suggest', kind: 'response', service: 'evershelf.suggest_location', timeoutSeconds: 10, mode: 'background', reuse: 'same-input',
    when: not(touched('location')), data: [
      { key: 'mode', value: choice([{ when: B('manual'), then: L('manual') }], L('barcode')) },
      { key: 'name', value: D('name') }, { key: 'barcode', value: D('barcode') },
      { key: 'category', value: R('resolve', ['product', 'category']) }, { key: 'product_id', value: D('productId', 'number') },
      { key: 'product_fingerprint', value: R('prepare', ['product_fingerprint']) },
    ], failWhen: any(compare(R('suggest', ['success'], 'boolean'), L(false)), not({ type: 'in', value: R('suggest', ['location']),
      in: ['dispensa', 'frigo', 'freezer', 'spice_rack', 'cabinet', 'altro', 'unknown'].map(L) })),
    failureText: L(''), assign: [
      { key: 'location', policy: 'untouched', value: R('suggest', ['location']),
        when: compare(R('suggest', ['location']), L('unknown'), 'ne') },
    ] },
  { id: 'readExpiry', kind: 'response', service: 'evershelf.read_expiry_image', timeoutSeconds: 45, mode: 'blocking',
    busyText: L('Reading Expiration Date'), data: [{ key: 'image', value: { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' } }],
    failWhen: all(not(expiryFound), exists(R('readExpiry', ['error']))),
    failureText: choice([
      { when: compare(R('readExpiry', ['http_code'], 'number'), L(429)),
        then: L('AI-based expiration date parsing is unavailable. Please enter the expiration date manually or try again later.') },
      { when: exists(R('readExpiry', ['error'])), then: R('readExpiry', ['error']) },
    ], L('Unable to read expiration date.')),
    assign: [
      { key: 'hasExpiry', policy: 'always', when: expiryFound, value: L(true) },
      { key: 'expiry', policy: 'always', when: expiryFound,
        value: choice([{ when: exists(R('readExpiry', ['expiry_date'])), then: R('readExpiry', ['expiry_date']) }], R('readExpiry', ['date'])) },
    ], status: [
      { when: expiryFound, severity: 'info', text: format('Expiration date read: {date}.', { date: D('expiry') }) },
      { severity: 'warning', text: L('No expiration date found in that image.') },
    ] },
  { id: 'add', kind: 'response', service: 'evershelf.add_scanned_item', timeoutSeconds: 20, mode: 'blocking', idempotencyKey: 'idempotency_key',
    exitWhileBusy: 'confirm', busyText: L('Adding Item'), data: [
      { pick: ['category', 'image_url', 'default_quantity', 'unit', 'notes', 'package_unit', 'nutriments'], from: { operation: 'resolve', path: ['product'] } },
      { key: 'barcode', value: D('barcode') }, { key: 'brand', value: D('brand') }, { key: 'location', value: D('location') },
      { key: 'name', value: D('name') }, { key: 'quantity', value: D('quantity', 'number') },
      { key: 'expiry_date', value: D('expiry'), when: B('hasExpiry') },
      { key: 'expiry_user_set', value: L(true), when: all(B('hasExpiry'), exists(D('expiry'))) },
      { key: 'prepared_food', value: D('prepared', 'boolean'), when: touched('prepared') },
      { key: 'product_id', value: D('productId', 'number') },
    ], failWhen: compare(R('add', ['success'], 'boolean'), L(false)),
    failureText: choice([
      { when: exists(R('add', ['message'])), then: R('add', ['message']) },
      { when: exists(R('add', ['error'])), then: R('add', ['error']) },
    ], format('Unable to add this item to {loc}.', { loc: locationTitles })) },
];
addItem.steps = [
  { id: 'barcode', instructions: [
    choice([{ when: any(B('manual'), exists(D('barcode'))), then: L('Review or enter the product name before continuing.') }], L('Use the product barcode to look up item details.')),
    choice([{ when: any(B('manual'), exists(D('barcode'))), then: L('') }], L('Center the barcode inside the camera window and hold steady.')),
  ], groups: [
    { id: 'camera', visibleWhen: all(not(B('manual')), not(exists(D('barcode')))), fields: [
      { key: 'barcode', label: 'Barcode', control: 'barcode-scanner', scanner: {
        symbologies: ['ean-13', 'ean-8', 'upc-e', 'upc-a', 'code-128'], cooldownMs: 800, onValue: [{ type: 'run', operation: 'resolve' }],
      } },
      { id: 'manualName', label: 'Manually Enter Name', control: 'button', do: [set('manual', L(true))] },
    ] },
    { id: 'item', visibleWhen: any(B('manual'), exists(D('barcode'))), fields: [
      { key: 'name', label: 'Product Name', control: 'text', required: true },
      { id: 'scanAgain', label: 'Scan Barcode Again', control: 'button', do: [
        { type: 'cancel', operation: 'resolve' }, { type: 'cancel', operation: 'prepare' },
        { type: 'set', key: 'barcode', value: { type: 'clear' } }, { type: 'set', key: 'name', value: { type: 'clear' } },
        { type: 'set', key: 'productId', value: { type: 'clear' } }, set('manual', L(false)),
      ] },
    ] },
  ], primary: {
    label: choice([{ when: any(B('manual'), exists(D('barcode')), exists(D('name'))), then: L('Next') }], L('Skip Barcode')),
    enabledWhen: all(not(operationState('resolve', 'running')), any(not(B('manual')), exists(D('name')))),
    do: [{ type: 'run', operation: 'prepare' }, { type: 'next' }],
  } },
  { id: 'expiry', instructions: [
    choice([
      { when: all(not(B('expiryManual')), not(B('hasExpiry'))), then: L('Take a clear photo of the printed expiration date.') },
      { when: operationState('readExpiry', 'succeeded'), then: L('Review or adjust the expiration date before continuing.') },
    ], L('Enter the expiration date manually, or read it from the camera.')),
    choice([{ when: all(not(B('expiryManual')), not(B('hasExpiry'))), then: L('Center it inside the camera window and keep the label flat.') }], L('')),
  ], groups: [
    { id: 'camera', visibleWhen: all(not(B('expiryManual')), not(B('hasExpiry'))), fields: [
      { id: 'photo', label: 'Expiration Date', control: 'photo-capture', capture: {
        maxSide: 1600, quality: 0.8, shutterLabel: 'Read Expiration Date', onCapture: [{ type: 'run', operation: 'readExpiry' }],
      } },
      { id: 'manualDate', label: 'Manually Enter Expiration Date', control: 'button', do: [set('expiryManual', L(true))] },
    ] },
    { id: 'expiration', visibleWhen: any(B('expiryManual'), B('hasExpiry')), fields: [
      { key: 'hasExpiry', label: 'Expiration Date', control: 'toggle' },
      { key: 'expiry', label: 'Expires', control: 'date', visibleWhen: B('hasExpiry') },
      { id: 'readAgain', label: 'Read Expiration Date', control: 'button', do: [set('expiryManual', L(false)), set('hasExpiry', L(false))] },
    ] },
    { id: 'quick', title: L('Quick Expiration Dates'), visibleWhen: any(B('expiryManual'), B('hasExpiry')), fields: [
      { key: 'expiry', id: 'expiryQuick', label: 'Expires In', control: 'date-presets', presets: [
        { label: '3 Days', add: { days: 3 } }, { label: '1 Week', add: { days: 7 } }, { label: '1 Month', add: { months: 1 } },
        { label: '6 Months', add: { months: 6 } }, { label: '1 Year', add: { months: 12 } },
      ], also: [set('hasExpiry', L(true))] },
    ] },
  ], primary: {
    label: choice([{ when: any(B('expiryManual'), exists(D('expiry'))), then: L('Next') }], L('Skip Expiration')),
    enabledWhen: all(not(operationState('readExpiry', 'running')), any(not(B('expiryManual')), not(B('hasExpiry')), exists(D('expiry')))),
    do: [{ type: 'next' }],
  } },
  { id: 'review', instructions: [format('Confirm the item details before adding it to your {loc}.', { loc: locationPhrases })], groups: [
    { id: 'item', fields: [
      { key: 'name', label: 'Product Name', control: 'text', required: true }, { key: 'quantity', label: 'Quantity', control: 'number' },
    ] },
    { id: 'location', title: L('Where should it be stored?'), footer: choice([
      { when: touched('location'), then: L('Location selected manually.') },
      { when: any(operationState('prepare', 'running'), operationState('suggest', 'running')), then: L('Checking previous items and the best storage location…') },
      { when: compare(R('suggest', ['location']), L('unknown')), then: L('No confident match; using the app default.') },
      { when: { type: 'in', value: R('suggest', ['source']), in: [L('history_barcode'), L('history_name')] }, then: L('Selected from your previous EverShelf entries.') },
      { when: operationState('suggest', 'succeeded'), then: L('Suggested for this product by EverShelf.') },
      { when: operationState('suggest', 'failed'), then: L('Storage suggestion unavailable; using the app default.') },
    ], L('Using the app default until EverShelf finds a better match.')), fields: [
      { key: 'location', label: 'Location', control: 'choice' },
    ] },
    { id: 'expiration', fields: [
      { key: 'hasExpiry', label: 'Expiration Date', control: 'toggle' },
      { key: 'expiry', label: 'Expires', control: 'date', visibleWhen: B('hasExpiry') },
    ] },
    { id: 'prepared', fields: [{ key: 'prepared', label: 'Prepared Food', control: 'toggle' }] },
  ], primary: { label: L('Add Item'), do: [{ type: 'submit' }] } },
];
addItem.submit = {
  operation: 'add', ensure: ['prepare'], requires: exists(D('name')),
  requiresText: format('Product name is required before adding to {loc}.', { loc: locationTitles }),
  done: { mode: 'confirm', title: L('Item Added'), message: format('Added to {loc}', { loc: locationTitles }) },
  refresh: [
    { providerId: 'records-inventory-pantry' }, { providerId: 'records-inventory-all-food' },
    { providerId: 'records-inventory-fridge' }, { providerId: 'records-inventory-freezer' },
    { providerId: 'records-inventory-spice-rack' }, { providerId: 'records-inventory-cabinet' },
  ],
};
addItem.exit = { whileBusy: 'cancel', confirm: { title: 'Stop Waiting?', message: 'The item may still be added.', confirmLabel: 'Stop' }, withChanges: 'confirm' };
const addItemProviders = addItem.submit.refresh.map((target: J) => target.providerId);
accept('form-flow-add-item', 'The §1.7 Add Item reference with five operations, three steps and both camera controls, without the Studio-only fallback.', addItem,
  inventoryProviders(addItemProviders));

const navigation = minimalFlow();
navigation.steps = [step('first', terminal('next')), step('second', terminal('goto'))];
navigation.steps[0].onEnter = [{ type: 'run', operation: 'save' }];
navigation.steps[0].secondary = { label: L('Skip'), do: [{ type: 'goto', step: 'second' }] };
navigation.steps[1].primary.do = [{ type: 'back' }, { type: 'submit' }];
accept('form-flow-step-navigation', 'Step actions use next, goto, back, a secondary Skip and onEnter.', navigation);

const kinds = minimalFlow();
kinds.draft.push({ key: 'done', kind: 'boolean' }, { key: 'quantity', kind: 'number', bounds: { min: 1, max: 10, step: 1 } },
  { key: 'expires', kind: 'date', initial: { type: 'clock', part: 'today' } }, { key: 'location', kind: 'choice', options: [{ value: 'home', label: 'Home' }] });
kinds.draft[0].maxLength = 200;
kinds.steps[0].groups[0].fields.push(
  { key: 'done', label: 'Done', control: 'toggle' }, { key: 'quantity', label: 'Quantity', control: 'number' }, { key: 'expires', label: 'Expires', control: 'date' },
  { key: 'location', label: 'Location', control: 'choice' });
accept('form-flow-draft-kinds', 'All five scalar draft kinds carry their bounds, limits and choice options.', kinds);

const operands = minimalFlow();
operands.steps[0].instructions = [{ type: 'format', pattern: '{draft} {result} {step}', args: { draft: D('title'), result: R('save', ['name']), step: { type: 'step', part: 'id' } } }];
operands.operations[0].data.push({ key: 'choice', value: { type: 'choose', cases: [{ when: touched('title'), then: D('title') }], otherwise: L('none') } });
operands.operations[0].target = { type: 'object', fields: { count: { type: 'math', op: 'add', args: [{ type: 'step', part: 'number' }, R('save', ['count'], 'number')] }, date: { type: 'date', op: 'days-between', from: D('title'), to: R('save', ['expires']) } } };
operands.operations[0].data.push({ key: 'source', value: { type: 'read', from: { type: 'source', sourceId: 'source-entity', path: ['state'] }, as: 'string', missing: 'unavailable' } });
accept('form-flow-operands', 'Draft, result, step and source reads compose through format, choose, math and date.', operands);

const predicates = minimalFlow();
predicates.steps[0].groups[0].visibleWhen = all(any(touched('title'), operationState('save', 'running')), not(operationState('save', 'failed')));
predicates.steps[0].groups[0].fields[0].enabledWhen = operationState('save', 'idle');
predicates.operations[0].kind = 'response';
predicates.operations[0].failWhen = any(touched('title'), operationState('save', 'failed'));
accept('form-flow-predicates', 'Touched and operation predicates compose in all, any and not.', predicates);

const policies = minimalFlow();
policies.draft.push({ key: 'done', kind: 'boolean' });
policies.operations[0].kind = 'response';
policies.operations[0].assign = [
  { key: 'title', value: R('save', ['title']), policy: 'always' },
  { key: 'done', value: R('save', ['done'], 'boolean'), policy: 'untouched', when: exists(R('save', ['done'], 'boolean')) },
];
accept('form-flow-assign-policies', 'A response operation assigns always and only while untouched, with a conditional assignment.', policies);

const thenChain = minimalFlow();
thenChain.operations = Array.from({ length: 4 }, (_, index) => ({ ...fire(`op${index}`), ...(index < 3 ? { then: [`op${index + 1}`] } : {}) }));
thenChain.submit.operation = 'op0';
accept('form-flow-then-chain', 'A form permits an acyclic A to B to C to D operation chain at depth four.', thenChain);

const pick = minimalFlow();
pick.operations[0].kind = 'response';
pick.operations[0].data = [{ pick: ['title', 'quantity'], from: { operation: 'save', path: ['product'] } }, { key: 'title', value: D('title'), when: touched('title') }];
accept('form-flow-pick-entry', 'A result pick forwards present paths alongside a conditional plain entry.', pick);

const fullSubmit = minimalFlow();
fullSubmit.operations[0].idempotencyKey = 'idempotency_key';
fullSubmit.operations.push(fire('ensure'));
fullSubmit.submit = { operation: 'save', ensure: ['ensure'], requires: exists(D('title')), requiresText: L('Title required.'),
  idempotencyKey: 'ignored', done: { mode: 'confirm', title: L('Saved'), message: L('The item is saved.') },
  refresh: [{ providerId: 'records-inventory-pantry' }, { sourceId: 'source-refresh' }] };
delete fullSubmit.submit.idempotencyKey;
accept('form-flow-submit-full', 'Submit covers ensure, requires, completion copy, idempotency and both refresh target kinds.', fullSubmit, copy => {
  inventoryProviders(['records-inventory-pantry'])(copy);
  copy.document.dataSources.push({ id: 'source-refresh', kind: 'model', model: 'pipeline@1', inputs: {
    title: 'Refresh fixture', parameters: [], request: { type: 'service-response', domain: 'script', service: 'form_flow_refresh', timeoutSeconds: 5, responseShape: { kind: 'string' } }, steps: [],
    output: { kind: 'scalar' }, schema: { kind: 'string' }, refresh: { on: ['manual'], staleAfterSeconds: 60 },
  } });
});

const exit = minimalFlow();
exit.exit = { whileBusy: 'confirm', confirm: { title: 'Stop?', message: 'A call is still running.', confirmLabel: 'Stop' }, withChanges: 'confirm' };
accept('form-flow-exit-confirm', 'Exit guards confirm while busy and when the draft has changes.', exit);

const presets = minimalFlow();
presets.draft.push({ key: 'done', kind: 'boolean' }, { key: 'expiry', kind: 'date' });
presets.steps[0].groups[0].fields.push({ key: 'expiry', label: 'Quick Dates', control: 'date-presets', presets: [
  { label: 'Today', add: { days: 0 } }, { label: 'Next Month', add: { months: 1 } },
], also: [set('done', L(true))] });
accept('form-flow-date-presets', 'Date presets cover days and months and run a follow-up action.', presets);

const scanner = minimalFlow();
scanner.steps[0].groups[0].fields[0].control = 'barcode-scanner';
scanner.steps[0].groups[0].fields[0].scanner = { symbologies: ['ean-13', 'qr', 'data-matrix'], cooldownMs: 500,
  armedWhen: compare(D('title'), L('')), onValue: [{ type: 'run', operation: 'save' }] };
accept('barcode-scanner-basic', 'A flow barcode scanner declares symbologies, cooldown, arming and onValue actions.', scanner);

const capture = minimalFlow();
capture.steps[0].groups[0].fields.push({ id: 'photo', label: 'Photo', control: 'photo-capture', capture: {
  maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'save' }],
} });
capture.operations[0].data = [{ key: 'image', value: { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' } }];
accept('photo-capture-basic', 'Photo capture runs an operation whose data reads the scoped input image.', capture);

reject('form-flow-provider-and-flow', 'Flow and provider props are mutually exclusive.', copy => {
  node(copy).props = { ...legacyProps(), flow: minimalFlow() };
}, issue('invalid_combination', '/document/pages/2/components/0/props/flow'));
reject('form-flow-with-presentation', 'A flow has its own header and cannot carry provider presentation.', copy => {
  node(copy).props.presentation = { subtitle: 'Provider copy' };
}, issue('invalid_combination', '/document/pages/2/components/0/props/presentation'));
reject('form-flow-fallback-in-publication', 'The Studio-only fallback is stripped before a flow is served.', copy => {
  node(copy).props.fallback = legacyProps();
}, issue('unknown_field', '/document/pages/2/components/0/props/fallback'), true);
reject('form-flow-unknown-key', 'A flow is a strict object.', changed(value => { value.wizard = true; }), issue('unknown_field', pointer('/wizard')));
reject('form-flow-duplicate-draft-key', 'Draft keys are unique.', changed(value => { value.draft.push({ ...value.draft[0] }); }), issue('duplicate_id', pointer('/draft/1/key')));
reject('form-flow-duplicate-step-id', 'Step ids are unique.', changed(value => { addStep(value, 'details'); }), issue('duplicate_id', pointer('/steps/1/id')));
reject('form-flow-duplicate-op-id', 'Operation ids are unique.', changed(value => { value.operations.push(fire('save')); }), issue('duplicate_id', pointer('/operations/1/id')));
reject('form-flow-duplicate-field-id', 'Field ids default to their key and are unique within a step.', changed(value => {
  value.steps[0].groups[0].fields.push({ key: 'title', label: 'Duplicate', control: 'text' });
}), issue('duplicate_id', pointer('/steps/0/groups/0/fields/1/id')));
reject('form-flow-unknown-bind', 'A field must bind a declared draft key.', copy => { field(copy).key = 'missing'; }, issue('invalid_reference', pointer('/steps/0/groups/0/fields/0/key')));
reject('form-flow-bind-kind-mismatch', 'A toggle cannot bind a text key.', copy => { field(copy).control = 'toggle'; }, specFirstIssues['form-flow-bind-kind-mismatch']);
reject('form-flow-choice-without-options', 'A choice draft requires options.', changed(value => { value.draft[0].kind = 'choice'; }), specFirstIssues['form-flow-choice-without-options']);
reject('form-flow-bounds-inverted', 'Number bounds cannot be inverted.', changed(value => { value.draft[0].kind = 'number'; value.draft[0].bounds = { min: 3, max: 2 }; }), specFirstIssues['form-flow-bounds-inverted']);
reject('form-flow-missing-timeout', 'Every operation names a timeout.', copy => { delete op(copy).timeoutSeconds; }, issue('missing_required', pointer('/operations/0/timeoutSeconds')));
reject('form-flow-timeout-zero', 'Operation timeout starts at one second.', copy => { op(copy).timeoutSeconds = 0; }, issue('invalid_value', pointer('/operations/0/timeoutSeconds')));
reject('form-flow-timeout-over-60', 'Operation timeout stops at sixty seconds.', copy => { op(copy).timeoutSeconds = 61; }, issue('invalid_value', pointer('/operations/0/timeoutSeconds')));
reject('form-flow-service-malformed', 'Operation services use domain.service.', copy => { op(copy).service = 'evershelf'; }, issue('invalid_value', pointer('/operations/0/service')));
reject('form-flow-assign-on-fire', 'A fire operation cannot assign response data.', copy => { op(copy).assign = [{ key: 'title', value: L('x'), policy: 'always' }]; }, issue('invalid_combination', pointer('/operations/0/assign')));
reject('form-flow-assign-unknown-key', 'An assignment names a declared draft key.', copy => { op(copy).kind = 'response'; op(copy).assign = [{ key: 'missing', value: L('x'), policy: 'always' }]; }, issue('invalid_reference', pointer('/operations/0/assign/0/key')));
reject('form-flow-assign-policy-unknown', 'Assignment policy is always or untouched.', copy => { op(copy).kind = 'response'; op(copy).assign = [{ key: 'title', value: L('x'), policy: 'block' }]; }, issue('unknown_variant', pointer('/operations/0/assign/0/policy')));
reject('form-flow-then-unknown', 'A then edge names an operation.', copy => { op(copy).then = ['missing']; }, issue('invalid_reference', pointer('/operations/0/then/0')));
reject('form-flow-then-cycle', 'Operation then edges are acyclic.', changed(value => {
  value.operations.push(fire('next')); value.operations[0].then = ['next']; value.operations[1].then = ['save'];
}), issue('invalid_reference', pointer('/operations/1/then/0')));
reject('form-flow-then-too-deep', 'Operation chains stop at depth four.', changed(value => {
  value.operations = Array.from({ length: 6 }, (_, index) => ({ ...fire(`op${index}`), ...(index < 5 ? { then: [`op${index + 1}`] } : {}) }));
  value.submit.operation = 'op0';
}), issue('limit_exceeded', pointer('/operations/4/then/0')));
reject('form-flow-result-unknown-op', 'A result read names an operation.', copy => { op(copy).failureText = R('missing', ['message']); }, issue('invalid_reference', pointer('/operations/0/failureText/from/operation')));
reject('form-flow-result-path-bad', 'Result paths reject reserved prototype segments.', copy => { op(copy).failureText = R('save', ['__proto__']); }, issue('invalid_value', pointer('/operations/0/failureText/from/path/0')));
reject('form-flow-input-outside-capture', 'An input read stands only in data for an onCapture operation.', copy => { op(copy).data[0].value = { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' }; }, issue('invalid_combination', pointer('/operations/0/data/0/value/from')));
reject('form-flow-draft-read-outside-flow', 'A draft read stands only inside a flow.', copy => {
  copy.document.pages[0].components[0].children[1].props.subtitle = { type: 'expr', value: D('title') };
}, specFirstIssues['form-flow-draft-read-outside-flow']);
reject('form-flow-step-operand-outside-flow', 'A step operand stands only inside a flow.', copy => {
  copy.document.pages[1].components[0].props.value = { type: 'expr', value: { type: 'step', part: 'number' } };
}, issue('invalid_combination', '/document/pages/1/components/0/props/value/value'));
reject('form-flow-touched-unknown-key', 'Touched predicates name a draft key.', copy => { field(copy).visibleWhen = touched('missing'); }, issue('invalid_reference', pointer('/steps/0/groups/0/fields/0/visibleWhen/key')));
reject('form-flow-operation-predicate-unknown-state', 'Operation states come from the closed state list.', copy => { field(copy).visibleWhen = operationState('save', 'busy'); }, issue('unknown_variant', pointer('/steps/0/groups/0/fields/0/visibleWhen/is/0')));
reject('form-flow-step-action-no-terminal', 'A step action ends in next, goto or submit.', copy => { flow(copy).steps[0].primary.do = [{ type: 'run', operation: 'save' }]; }, issue('invalid_value', pointer('/steps/0/primary/do')));
reject('form-flow-step-action-two-terminals', 'A step action has exactly one terminal action.', copy => { flow(copy).steps[0].primary.do = [{ type: 'goto', step: 'details' }, { type: 'submit' }]; }, issue('invalid_value', pointer('/steps/0/primary/do/1')));
reject('form-flow-next-on-last-step', 'The last step cannot go next.', changed(value => {
  value.steps[0].primary.do = [{ type: 'next' }]; addStep(value, 'review', { type: 'next' });
}), specFirstIssues['form-flow-next-on-last-step']);
reject('form-flow-goto-unknown', 'A goto names a step.', copy => { flow(copy).steps[0].primary.do = [{ type: 'goto', step: 'missing' }]; }, issue('invalid_reference', pointer('/steps/0/primary/do/0/step')));
reject('form-flow-unreachable-step', 'Every step is reachable from step one by next or goto.', changed(value => {
  addStep(value, 'second'); addStep(value, 'third');
  value.steps[0].primary.do = [{ type: 'next' }]; value.steps[1].primary.do = [{ type: 'submit' }];
}), issue('invalid_reference', pointer('/steps/2/id')));
reject('form-flow-no-submit-path', 'A reachable step can submit the flow.', changed(value => {
  addStep(value, 'second', { type: 'goto', step: 'details' }); value.steps[0].primary.do = [{ type: 'next' }];
}), issue('invalid_reference', pointer('/submit')));
reject('form-flow-submit-op-unknown', 'Submit names an operation.', copy => { flow(copy).submit.operation = 'missing'; }, issue('invalid_reference', pointer('/submit/operation')));
reject('form-flow-submit-background', 'Submit is a blocking operation.', copy => { op(copy).mode = 'background'; }, issue('invalid_combination', pointer('/submit/operation')));
reject('form-flow-requires-without-text', 'A submit requirement includes refusal copy.', copy => { flow(copy).submit.requires = exists(D('title')); }, issue('missing_required', pointer('/submit/requiresText')));
reject('form-flow-idempotency-collides', 'Idempotency keys do not collide with service data keys.', copy => { op(copy).idempotencyKey = 'title'; }, issue('invalid_combination', pointer('/operations/0/idempotencyKey')));
reject('form-flow-refresh-unknown', 'A refresh target names a known provider.', copy => { flow(copy).submit.refresh = [{ providerId: 'missing-provider' }]; }, issue('invalid_reference', pointer('/submit/refresh/0/providerId')));
reject('form-flow-exit-confirm-without-copy', 'A confirming busy exit supplies copy.', copy => { flow(copy).exit = { whileBusy: 'confirm' }; }, issue('missing_required', pointer('/exit/confirm')));
reject('form-flow-success-push', 'Form success remains back, dismiss or dismiss-then-push.', copy => { node(copy).success = { type: 'push', pageId: 'page-echo', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' }; }, issue('invalid_combination', '/document/pages/2/components/0/success'));
reject('form-flow-draft-limit', 'A flow holds at most 32 draft keys.', changed(value => { value.draft = Array.from({ length: 33 }, (_, index) => ({ key: `key${index}`, kind: 'text' })); }), issue('limit_exceeded', pointer('/draft')));
reject('form-flow-steps-limit', 'A flow holds at most eight steps.', changed(value => {
  value.steps = Array.from({ length: 9 }, (_, index) => step(`step${index}`, { type: 'submit' }));
}), issue('limit_exceeded', pointer('/steps')));
reject('form-flow-ops-limit', 'A flow holds at most sixteen operations.', changed(value => { value.operations = Array.from({ length: 17 }, (_, index) => fire(`op${index}`)); }), issue('limit_exceeded', pointer('/operations')));
reject('form-flow-data-limit', 'An operation holds at most 32 data entries.', copy => { op(copy).data = Array.from({ length: 33 }, (_, index) => ({ key: `data${index}`, value: L(index) })); }, issue('limit_exceeded', pointer('/operations/0/data')));
reject('form-flow-presets-on-text', 'Date presets stand only on date-presets controls.', copy => { field(copy).presets = [{ label: 'Today', add: { days: 0 } }]; }, issue('invalid_combination', pointer('/steps/0/groups/0/fields/0/presets')));
reject('form-flow-button-with-key', 'A button carries an id, not a draft key.', copy => {
  flow(copy).draft.push({ key: 'done', kind: 'boolean' });
  field(copy).control = 'button'; field(copy).do = [set('done', L(true))];
}, issue('invalid_combination', pointer('/steps/0/groups/0/fields/0/key')));
reject('form-flow-two-forms', 'A surface still holds only one form.', copy => {
  copy.document.pages[2].components.push({ ...structuredClone(node(copy)), id: 'second-form' });
}, issue('invalid_combination', '/document/pages/2/components/1'));
reject('barcode-scanner-outside-flow', 'A barcode scanner cannot stand on a provider form.', copy => {
  node(copy).props = { ...legacyProps(), fields: [{ key: 'title', label: 'Barcode', control: 'barcode-scanner' }] };
}, issue('invalid_combination', '/document/pages/2/components/0/props/fields/0/control'));
reject('barcode-scanner-missing-config', 'A barcode scanner requires scanner settings.', copy => { field(copy).control = 'barcode-scanner'; }, issue('missing_required', pointer('/steps/0/groups/0/fields/0/scanner')));
reject('barcode-scanner-unknown-symbology', 'Barcode symbologies come from the closed capability list.', copy => {
  field(copy).control = 'barcode-scanner'; field(copy).scanner = { symbologies: ['pdf-417'], cooldownMs: 500, onValue: [] };
}, issue('unknown_variant', pointer('/steps/0/groups/0/fields/0/scanner/symbologies/0')));
reject('barcode-scanner-cooldown-range', 'Barcode cooldown starts at 250 milliseconds.', copy => {
  field(copy).control = 'barcode-scanner'; field(copy).scanner = { symbologies: ['qr'], cooldownMs: 100, onValue: [] };
}, issue('invalid_value', pointer('/steps/0/groups/0/fields/0/scanner/cooldownMs')));
reject('barcode-scanner-bound-non-text', 'A barcode scanner binds a text draft key.', copy => {
  flow(copy).draft.push({ key: 'done', kind: 'boolean' });
  const target = field(copy); target.id = 'barcode'; target.key = 'done'; target.control = 'barcode-scanner';
  target.scanner = { symbologies: ['qr'], cooldownMs: 500, onValue: [] };
}, specFirstIssues['barcode-scanner-bound-non-text']);
reject('photo-capture-with-key', 'Photo capture never binds a draft key.', copy => {
  field(copy).control = 'photo-capture'; field(copy).capture = { maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'save' }] };
  op(copy).data = [{ key: 'image', value: { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' } }];
}, issue('invalid_combination', pointer('/steps/0/groups/0/fields/0/key')));
reject('photo-capture-no-run', 'Capture actions include a run operation.', copy => {
  delete field(copy).key; field(copy).id = 'photo'; field(copy).control = 'photo-capture'; field(copy).capture = { maxSide: 1600, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'cancel', operation: 'save' }] };
}, issue('invalid_value', pointer('/steps/0/groups/0/fields/0/capture/onCapture')));
reject('photo-capture-size-range', 'Photo maximum side stops at 2048.', copy => {
  delete field(copy).key; field(copy).id = 'photo'; field(copy).control = 'photo-capture'; field(copy).capture = { maxSide: 4096, quality: 0.8, shutterLabel: 'Capture', onCapture: [{ type: 'run', operation: 'save' }] };
  op(copy).data = [{ key: 'image', value: { type: 'read', from: { type: 'input' }, as: 'string', missing: 'unavailable' } }];
}, issue('invalid_value', pointer('/steps/0/groups/0/fields/0/capture/maxSide')));
reject('form-flow-capability-missing', 'The publication manifest declares form-flow when its document uses one.', copy => {
  copy.capabilities = copy.capabilities.filter((capability: string) => capability !== 'sh.form-flow@1');
}, issue('capability_manifest_mismatch', '/capabilities'), true);
reject('form-flow-also-on-text', 'Preset follow-up actions stand only on date-presets.', copy => {
  flow(copy).draft.push({ key: 'done', kind: 'boolean' }); field(copy).also = [set('done', L(true))];
}, issue('invalid_combination', pointer('/steps/0/groups/0/fields/0/also')));
reject('form-flow-exit-busy-background', 'Exit while busy policy applies only to blocking operations.', copy => { op(copy).mode = 'background'; op(copy).exitWhileBusy = 'confirm'; }, issue('invalid_combination', pointer('/operations/0/exitWhileBusy')));
reject('form-flow-status-limit', 'An operation holds at most four status entries.', copy => {
  op(copy).status = Array.from({ length: 5 }, () => ({ text: L('Status'), severity: 'info' }));
}, issue('limit_exceeded', pointer('/operations/0/status')));

const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const next = new Set(entries.map(entry => entry.file));
for (const { file } of index.cases)
  if (/^reject\/(?:pending-)?(?:form-flow|barcode-scanner|photo-capture)-/.test(file) && !next.has(file)) unlinkSync(path.join(root, file));
index.cases = index.cases.filter((item: J) => !/^(?:accept|reject)\/(?:pending-)?(?:form-flow|barcode-scanner|photo-capture)-/.test(item.file));
index.cases.push(...entries);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);

// MARK: Evaluation corpus

type EvaluationEvent =
  | { set: { key: string; value: Json } }
  | { press: string }
  | { scan: string }
  | { capture: string }
  | { settle: string }
  | { clear: string }
  | { tick: number }
  | { reopen: true }
  | { exit: true; confirmed?: boolean; decision?: ExitDecision };
interface EvaluationCase {
  format: 1;
  name: string;
  note: string;
  subject: { formflow: J };
  env: {
    params?: Record<string, Json>; sources?: Record<string, { status: 'value'; value: Json }>;
    viewer?: Environment['viewer']; clock: string; timeZone?: string;
    responses: Record<string, ({ after: number; json: Json } | { after: number; error: 'timeout' | 'transport' })[]>;
  };
  expected: { events: EvaluationEvent[]; snapshots: FlowSnapshot[] };
}
const evalDir = path.join(root, 'evaluation');
const evalCases: EvaluationCase[] = [];
const evalLiteral = (value: Json) => L(value);
const evalOperation = (id: string, extra: J = {}) => ({
  id, kind: 'response', service: `fixture.${id}`, data: [{ key: 'title', value: D('title') }],
  timeoutSeconds: 5, mode: 'background', failureText: L(`Unable to ${id}.`), ...extra,
});
const evalStep = (id: string, primary: J, fields: J[] = [{ key: 'title', label: 'Title', control: 'text' }]) => ({
  id, groups: [{ id: 'main', fields }], primary: { label: L('Continue'), do: [primary] },
});
const evalFlow = (operations: J[], options: J = {}) => ({
  draft: [{ key: 'title', kind: 'text' }],
  steps: [evalStep('details', { type: 'submit' }, [
    { key: 'title', label: 'Title', control: 'text' },
    ...operations.map(item => ({ id: `run-${item.id}`, label: `Run ${item.id}`, control: 'button', do: [{ type: 'run', operation: item.id }] })),
  ])],
  operations,
  submit: { operation: operations[0]?.id ?? 'save', done: { mode: 'confirm', title: L('Done') } },
  ...options,
});
const evalEnv = (responses: EvaluationCase['env']['responses'] = {}, extra: Partial<EvaluationCase['env']> = {}): EvaluationCase['env'] =>
  ({ clock: '2026-01-31T12:00:00Z', timeZone: 'UTC', responses, ...extra });
const evaluation = (name: string, note: string, formflow: J, events: EvaluationEvent[], env = evalEnv()) => {
  evalCases.push({ format: 1, name, note, subject: { formflow }, env, expected: { events, snapshots: [] } });
};
const flush = async () => await new Promise<void>(resolve => setImmediate(resolve));

async function runEvaluation(entry: EvaluationCase): Promise<FlowSnapshot[]> {
  let now = Date.parse(entry.env.clock);
  const responses = new Map(Object.entries(entry.env.responses).map(([id, list]) => [id, [...list]]));
  const waiting = new Map<string, { resolve: (json: Json) => void; reject: (error: unknown) => void }[]>();
  const activeDeadlines = new Map<string, number[]>();
  const host: FlowHost = {
    async call(call) {
      const id = call.id;
      const deadlines = activeDeadlines.get(id) ?? [];
      deadlines.push(now + call.timeoutMs);
      activeDeadlines.set(id, deadlines);
      return await new Promise<Json>((resolve, reject) => {
        const list = waiting.get(id) ?? [];
        list.push({ resolve, reject });
        waiting.set(id, list);
      });
    },
    now: () => new Date(now), timeZone: entry.env.timeZone ?? 'UTC',
    uuid: (() => { let count = 0; return () => `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`; })(),
    async refresh() {},
  };
  const environment: Environment = {
    read: (sourceId, segments) => entry.env.sources?.[`${sourceId}/${segments.join('/')}`] ?? unavailable,
    viewer: entry.env.viewer,
    params: entry.env.params ? { get: key => entry.env.params![key] } : undefined,
    clock: (() => {
      const date = new Date(entry.env.clock);
      return { now: date.toISOString().slice(0, 19), utcOffsetMinutes: 0 };
    })(),
  };
  let session = createFlowSession(entry.subject.formflow, environment, host);
  const snapshots: FlowSnapshot[] = [];
  for (const event of entry.expected.events) {
    if ('set' in event) session.set(event.set.key, event.set.value);
    else if ('press' in event) { void session.press(event.press); }
    else if ('scan' in event) { void session.scan(event.scan); }
    else if ('capture' in event) { void session.capture(event.capture); }
    else if ('clear' in event) session.clear(event.clear);
    else if ('tick' in event) {
      const nearest = Math.min(...[...activeDeadlines.values()].flat());
      if (nearest !== Infinity && now + event.tick >= nearest) {
        const states = session.snapshot().ops;
        if ([...activeDeadlines].some(([id, deadlines]) => states[id] === 'running'
          && deadlines.some(deadline => now + event.tick >= deadline)))
          throw new Error(`${entry.name}: tick reaches an active operation timeout`);
      }
      now += event.tick;
    }
    else if ('reopen' in event) {
      session.close();
      session = createFlowSession(entry.subject.formflow, environment, host);
    } else if ('settle' in event) {
      const response = responses.get(event.settle)?.shift();
      const call = waiting.get(event.settle)?.shift();
      const deadlines = activeDeadlines.get(event.settle);
      deadlines?.shift();
      if (deadlines?.length === 0) activeDeadlines.delete(event.settle);
      if (!response || !call) throw new Error(`${entry.name}: no scripted response or call for ${event.settle}; waiting=${[...waiting].map(([id, list]) => `${id}:${list.length}`).join(',')}; last=${JSON.stringify(snapshots.at(-1))}`);
      if ('error' in response) call.reject(new FlowCallError(response.error));
      else call.resolve(response.json);
    } else {
      const decision = session.exit(event.confirmed ? { confirmed: true } : undefined);
      if (event.decision && JSON.stringify(decision) !== JSON.stringify(event.decision))
        throw new Error(`${entry.name}: expected exit ${JSON.stringify(event.decision)}, got ${JSON.stringify(decision)}`);
    }
    await flush();
    snapshots.push(session.snapshot());
  }
  session.close();
  await flush();
  return snapshots;
}

const unavailable = { status: 'unavailable' as const };
const initial = evalFlow([], { draft: [
  { key: 'fromParam', kind: 'text', initial: { type: 'param', name: 'name' } },
  { key: 'fromSource', kind: 'text', initial: D('sourceValue') },
  { key: 'today', kind: 'date', initial: { type: 'clock', part: 'today' } },
], steps: [evalStep('details', { type: 'submit' }, [
  { key: 'fromParam', label: 'Param', control: 'text' }, { key: 'fromSource', label: 'Source', control: 'text' },
  { key: 'today', label: 'Today', control: 'date' },
])] });
initial.submit = { operation: 'save', done: { mode: 'dismiss', title: L('Done') } };
initial.operations = [{ ...evalOperation('save'), data: [] }];
initial.steps[0].primary.do = [{ type: 'submit' }];
initial.draft[1].initial = { type: 'read', from: { type: 'source', sourceId: 'fixture', path: ['name'] }, as: 'string', missing: 'unavailable' };
evaluation('form-flow-open-initials', 'Initial values read params, a source and the clock once, while nothing is touched.', initial,
  [{ tick: 0 }], evalEnv({}, {
    params: { name: 'From parameter' }, sources: { 'fixture/name': { status: 'value', value: 'From source' } },
  }));

const editTouches = evalFlow([], { draft: [{ key: 'title', kind: 'text' }, { key: 'amount', kind: 'number' }] });
editTouches.operations = [evalOperation('save')];
editTouches.submit.operation = 'save';
editTouches.steps[0].groups[0].fields.push({ id: 'clear', label: 'Clear', control: 'button', do: [{ type: 'set', key: 'title', value: { type: 'clear' } }] });
evaluation('form-flow-edit-touches', 'User edits and user set actions touch a key; set clear untouches it.', editTouches,
  [{ set: { key: 'title', value: 'Edited' } }, { press: 'clear' }]);

const clearEvent = evalFlow([evalOperation('save')]);
evaluation('form-flow-clear-event', 'The clear session method removes a draft value and marks it touched.', clearEvent,
  [{ set: { key: 'title', value: 'Remove me' } }, { clear: 'title' }]);

const untouched = evalFlow([evalOperation('assign', {
  assign: [{ key: 'title', value: R('assign', ['title']), policy: 'untouched' }],
})]);
evaluation('form-flow-assign-untouched-skips', 'A response assign with untouched policy preserves a user edit.', untouched,
  [{ set: { key: 'title', value: 'User' } }, { press: 'run-assign' }, { settle: 'assign' }],
  evalEnv({ assign: [{ after: 0, json: { title: 'Server' } }] }));

const coercion = evalFlow([evalOperation('assign', {
  assign: [
    { key: 'amount', value: R('assign', ['title']), policy: 'always' },
    { key: 'title', value: R('assign', ['title']), policy: 'always' },
  ],
})], { draft: [{ key: 'title', kind: 'text' }, { key: 'amount', kind: 'number' }] });
evaluation('form-flow-assign-coercion-skip', 'A coercion failure skips only that assignment.', coercion,
  [{ press: 'run-assign' }, { settle: 'assign' }], evalEnv({ assign: [{ after: 0, json: { title: 'Text answer' } }] }));

const whenSkipped = evalFlow([evalOperation('skip', { when: compare(L(1), L(2)) })]);
evaluation('form-flow-when-skipped', 'A false operation when skips the call and its then chain.', whenSkipped, [{ press: 'run-skip' }]);

const omitted = evalFlow([evalOperation('omit', {
  data: [{ key: 'missing', value: D('missing') }, { key: 'literal', value: L(null) }],
})], { draft: [{ key: 'title', kind: 'text' }, { key: 'missing', kind: 'text' }] });
evaluation('form-flow-unavailable-entry-omitted', 'Unavailable data entries are omitted while literal null remains authored data.', omitted,
  [{ press: 'run-omit' }, { settle: 'omit' }], evalEnv({ omit: [{ after: 0, json: {} }] }));

const reuse = evalFlow([evalOperation('reuse', { reuse: 'same-input' })]);
evaluation('form-flow-reuse-same-input', 'Equal successful input makes no call; changed input calls again.', reuse, [
  { set: { key: 'title', value: 'One' } }, { press: 'run-reuse' }, { settle: 'reuse' },
  { press: 'run-reuse' }, { set: { key: 'title', value: 'Two' } }, { press: 'run-reuse' }, { settle: 'reuse' },
], evalEnv({ reuse: [{ after: 0, json: { ok: true } }, { after: 0, json: { ok: true } }] }));

const generations = evalFlow([evalOperation('lookup', {
  assign: [{ key: 'title', value: R('lookup', ['title']), policy: 'always' }],
})]);
evaluation('form-flow-generation-drops-stale', 'A later run owns the generation; the older response cannot assign.', generations, [
  { set: { key: 'title', value: 'One' } }, { press: 'run-lookup' }, { set: { key: 'title', value: 'Two' } },
  { press: 'run-lookup' }, { settle: 'lookup' }, { settle: 'lookup' },
], evalEnv({ lookup: [{ after: 0, json: { title: 'Stale' } }, { after: 0, json: { title: 'Fresh' } }] }));

const staleDeadline = evalFlow([evalOperation('lookup')]);
evaluation('form-flow-stale-settle-keeps-new-deadline', 'Settling a superseded call leaves the newer pending call guarded by its own deadline.', staleDeadline, [
  { set: { key: 'title', value: 'One' } }, { press: 'run-lookup' }, { tick: 1_000 },
  { set: { key: 'title', value: 'Two' } }, { press: 'run-lookup' }, { settle: 'lookup' },
  { tick: 3_999 }, { settle: 'lookup' },
], evalEnv({ lookup: [{ after: 0, json: { title: 'Stale' } }, { after: 0, json: { title: 'Fresh' } }] }));

const canceled = evalFlow([evalOperation('lookup', {
  assign: [{ key: 'title', value: R('lookup', ['title']), policy: 'always' }],
})]);
canceled.steps[0].groups[0].fields.push({ id: 'cancel-lookup', label: 'Cancel', control: 'button', do: [{ type: 'cancel', operation: 'lookup' }] });
evaluation('form-flow-cancel-drops', 'Cancel drops an in-flight operation and restores idle without assigning.', canceled,
  [{ press: 'run-lookup' }, { press: 'cancel-lookup' }, { settle: 'lookup' }], evalEnv({ lookup: [{ after: 0, json: { title: 'Late' } }] }));

const skippedRerun = evalFlow([evalOperation('lookup', {
  when: exists(D('title')), assign: [{ key: 'title', value: R('lookup', ['title']), policy: 'always' }],
})]);
evaluation('form-flow-when-skipped-cancels', 'A skipped rerun cancels the in-flight generation and discards its late response.', skippedRerun,
  [{ set: { key: 'title', value: 'One' } }, { press: 'run-lookup' }, { clear: 'title' }, { press: 'run-lookup' }, { settle: 'lookup' }],
  evalEnv({ lookup: [{ after: 0, json: { title: 'Late' } }] }));

const fail = evalFlow([evalOperation('check', {
  failWhen: compare(R('check', ['success'], 'boolean'), L(false)),
})]);
evaluation('form-flow-fail-when', 'A matching failWhen marks the response failed and never assigns it.', fail,
  [{ press: 'run-check' }, { settle: 'check' }], evalEnv({ check: [{ after: 0, json: { success: false } }] }));

const timeout = evalFlow([evalOperation('slow', { failureText: L('That took too long.') })]);
evaluation('form-flow-timeout', 'A host timeout becomes the operation failure text.', timeout,
  [{ press: 'run-slow' }, { settle: 'slow' }], evalEnv({ slow: [{ after: 1_000, error: 'timeout' }] }));

const then = evalFlow([
  evalOperation('first', { then: ['second'] }), evalOperation('second', { then: ['third'] }), evalOperation('third'),
]);
evaluation('form-flow-then-chain-order', 'Then operations start after success in authored order.', then,
  [{ press: 'run-first' }, { settle: 'first' }, { settle: 'second' }, { settle: 'third' }],
  evalEnv({ first: [{ after: 0, json: {} }], second: [{ after: 0, json: {} }], third: [{ after: 0, json: {} }] }));

const blocking = evalFlow([evalOperation('block', { mode: 'blocking', busyText: L('Working') }), evalOperation('background')]);
evaluation('form-flow-blocking-busy', 'Only a running blocking operation makes the form busy.', blocking, [
  { press: 'run-block' }, { settle: 'block' }, { press: 'run-background' },
], evalEnv({ block: [{ after: 0, json: {} }], background: [{ after: 0, json: {} }] }));

const requiredSubmit = evalFlow([evalOperation('save', { mode: 'blocking' })]);
requiredSubmit.submit.requires = exists(D('title'));
requiredSubmit.submit.requiresText = L('A title is required.');
evaluation('form-flow-submit-requires', 'A false submit requirement refuses the call with its copy.', requiredSubmit, [{ press: 'primary' }]);

const requiredField = evalFlow([evalOperation('save', { mode: 'blocking' })]);
requiredField.steps[0].groups[0].fields[0].required = true;
evaluation('form-flow-submit-required-field', 'A missing required field on a visited step refuses the call with field-specific generic copy.', requiredField,
  [{ press: 'primary' }]);

const ensure = evalFlow([evalOperation('prepare', { reuse: 'same-input' }), evalOperation('save', { mode: 'blocking' })]);
ensure.submit = { operation: 'save', ensure: ['prepare'], done: { mode: 'confirm', title: L('Saved') } };
evaluation('form-flow-submit-ensure-reuses', 'Submit awaits and reuses an unchanged in-flight ensure operation.', ensure, [
  { press: 'run-prepare' }, { press: 'primary' }, { settle: 'prepare' }, { settle: 'save' },
], evalEnv({ prepare: [{ after: 0, json: {} }], save: [{ after: 0, json: {} }] }));

const ensureRerun = structuredClone(ensure);
evaluation('form-flow-submit-ensure-reruns', 'Changed ensure input runs again before submit.', ensureRerun, [
  { set: { key: 'title', value: 'Before' } }, { press: 'run-prepare' }, { settle: 'prepare' },
  { set: { key: 'title', value: 'After' } }, { press: 'primary' }, { settle: 'prepare' }, { settle: 'save' },
], evalEnv({ prepare: [{ after: 0, json: {} }, { after: 0, json: {} }], save: [{ after: 0, json: {} }] }));

const blocked = evalFlow([evalOperation('prepare', { failWhen: exists(R('prepare', ['message'])), blocksSubmit: true }), evalOperation('save', { mode: 'blocking' })]);
blocked.submit = { operation: 'save', ensure: ['prepare'], done: { mode: 'confirm', title: L('Saved') } };
evaluation('form-flow-submit-blocked', 'A failed blocksSubmit operation refuses submission with that operation failure.', blocked, [
  { press: 'run-prepare' }, { settle: 'prepare' }, { press: 'primary' }, { settle: 'prepare' },
], evalEnv({ prepare: [
  { after: 0, json: { message: 'Already saved.' } }, { after: 0, json: { message: 'Already saved.' } },
] }));

const idempotent = evalFlow([evalOperation('save', { mode: 'blocking', idempotencyKey: 'request_id' })]);
idempotent.submit.operation = 'save';
evaluation('form-flow-idempotency-reuse', 'A submit failure reuses the UUID for equal data and changes it after an edit.', idempotent, [
  { set: { key: 'title', value: 'One' } }, { press: 'primary' }, { settle: 'save' },
  { press: 'primary' }, { settle: 'save' }, { set: { key: 'title', value: 'Two' } }, { press: 'primary' }, { settle: 'save' },
], evalEnv({ save: [
  { after: 0, error: 'transport' }, { after: 0, error: 'transport' }, { after: 0, json: { success: true } },
] }));

const submitFailure = structuredClone(idempotent);
submitFailure.submit.done = { mode: 'confirm', title: L('Saved') };
evaluation('form-flow-submit-failure-returns', 'A submit failure keeps the submitting step and shows failure copy.', submitFailure,
  [{ press: 'primary' }, { settle: 'save' }], evalEnv({ save: [{ after: 0, error: 'transport' }] }));

for (const mode of ['confirm', 'dismiss'] as const) {
  const complete = evalFlow([evalOperation('save', { mode: 'blocking' })]);
  complete.submit = { operation: 'save', done: { mode, title: L('Item Added'), message: L('Added to Pantry') } };
  evaluation(`form-flow-done-${mode}`, mode === 'confirm' ? 'A confirming submit enters the completion state.' : 'A dismissing submit completes immediately.',
    complete, [{ press: 'primary' }, { settle: 'save' }], evalEnv({ save: [{ after: 0, json: {} }] }));
}

const historyNavigation = evalFlow([], { steps: [
  { ...evalStep('start', { type: 'goto', step: 'review' }), groups: [{ id: 'main', fields: [{ key: 'title', label: 'Title', control: 'text' }] }] },
  { ...evalStep('skipped', { type: 'goto', step: 'review' }) },
  { ...evalStep('review', { type: 'submit' }) },
] });
historyNavigation.operations = [evalOperation('save', { mode: 'blocking' })];
historyNavigation.submit.operation = 'save';
historyNavigation.steps[2].groups[0].fields.push({ id: 'back', label: 'Back', control: 'button', do: [{ type: 'back' }] });
evaluation('form-flow-navigation-history', 'Goto pushes the visit and Back returns to that origin, not array order.', historyNavigation,
  [{ press: 'primary' }, { press: 'back' }]);

const months = evalFlow([], { draft: [{ key: 'expiry', kind: 'date' }, { key: 'active', kind: 'boolean' }] });
months.operations = [evalOperation('save')];
months.submit.operation = 'save';
months.steps = [{
  ...evalStep('details', { type: 'submit' }, [
    { key: 'expiry', id: 'expiryQuick', label: 'Expiry', control: 'date-presets',
      presets: [{ label: 'Next month', add: { months: 1 } }], also: [
        { type: 'set', key: 'active', value: { type: 'operand', value: L(true) } },
      ] },
  ]),
}];
evaluation('form-flow-date-presets-months', 'Adding a calendar month clamps January 31 to February 28 and runs also.', months, [{ press: 'expiryQuick' }]);

const scannerFlow = evalFlow([evalOperation('resolve')], { draft: [{ key: 'barcode', kind: 'text' }] });
scannerFlow.steps = [{ ...evalStep('scan', { type: 'submit' }, [
  { key: 'barcode', label: 'Barcode', control: 'barcode-scanner', scanner: {
    symbologies: ['ean-13'], cooldownMs: 800, armedWhen: not(exists(D('barcode'))), onValue: [{ type: 'run', operation: 'resolve' }],
  } },
  { id: 'clear', label: 'Clear', control: 'button', do: [{ type: 'set', key: 'barcode', value: { type: 'clear' } }] },
]) }];
evaluation('form-flow-scanner-armed', 'A scan is ignored when its key is set; within cooldown a fresh scan is ignored too.', scannerFlow, [
  { set: { key: 'barcode', value: 'Existing' } }, { scan: 'First' }, { press: 'clear' }, { scan: 'Second' },
  { settle: 'resolve' }, { press: 'clear' }, { scan: 'Third' }, { tick: 900 }, { scan: 'Fourth' }, { settle: 'resolve' },
], evalEnv({ resolve: [{ after: 0, json: {} }, { after: 0, json: {} }] }));

const picked = evalFlow([evalOperation('source'), evalOperation('consume')]);
picked.operations[1].data = [{ pick: ['title', 'empty'], from: { operation: 'source', path: ['product'] } }];
evaluation('form-flow-pick', 'Pick copies present non-empty values and nested objects.', picked,
  [{ press: 'run-source' }, { settle: 'source' }, { press: 'run-consume' }, { settle: 'consume' }],
  evalEnv({ source: [{ after: 0, json: { product: { title: 'Soup', empty: '', nested: { code: 'x' } } } }], consume: [{ after: 0, json: {} }] }));

const addItemEvaluation = () => structuredClone(addItem);
const addHappy = {
  resolve: { found: true, product: { id: 42, name: 'Tomatoes', brand: 'Garden', category: 'canned', barcode: '12345', prepared_food: false } },
  prepare: { success: true, id: '42', product_fingerprint: 'fp-42', prepared_food: false },
  suggest: { success: true, location: 'dispensa', source: 'history_barcode' },
  readExpiry: { success: true, found: true, expiry_date: '2027-01-31' },
  add: { success: true },
};
const happyEvents: EvaluationEvent[] = [
  { scan: '12345' }, { settle: 'resolve' }, { settle: 'prepare' }, { settle: 'suggest' },
  { press: 'primary' }, { capture: 'data:image/jpeg;base64,AAA=' }, { settle: 'readExpiry' },
  { press: 'primary' }, { press: 'primary' }, { settle: 'add' },
];
evaluation('form-flow-add-item-happy', 'The Add Item flow walks barcode, prepare, suggest, capture, review and successful completion.',
  addItemEvaluation(), happyEvents, evalEnv(Object.fromEntries(Object.entries(addHappy).map(([id, json]) =>
    [id, [{ after: 0, json }]]))));

const requiredName = addItemEvaluation();
evaluation('form-flow-add-item-required-name', 'Setting the required product name to an empty string refuses Add with requiresText and makes no call.', requiredName, [
  { press: 'manualName' }, { set: { key: 'name', value: 'Loose Tomatoes' } }, { press: 'primary' },
  { settle: 'prepare' }, { settle: 'suggest' }, { press: 'primary' }, { set: { key: 'name', value: '' } }, { press: 'primary' },
], evalEnv({ prepare: [{ after: 0, json: addHappy.prepare }], suggest: [{ after: 0, json: addHappy.suggest }] }));

const requiredNameWhitespace = addItemEvaluation();
evaluation('form-flow-add-item-required-name-whitespace', 'Setting the required product name to whitespace refuses Add with requiresText and makes no call.', requiredNameWhitespace, [
  { press: 'manualName' }, { set: { key: 'name', value: 'Loose Tomatoes' } }, { press: 'primary' },
  { settle: 'prepare' }, { settle: 'suggest' }, { press: 'primary' }, { set: { key: 'name', value: '   ' } }, { press: 'primary' },
], evalEnv({ prepare: [{ after: 0, json: addHappy.prepare }], suggest: [{ after: 0, json: addHappy.suggest }] }));

const barcodeUsed = addItemEvaluation();
evaluation('form-flow-add-item-barcode-used', 'A prepare barcode_already_used response blocks Add and preserves the message.', barcodeUsed, [
  { scan: '12345' }, { settle: 'resolve' }, { settle: 'prepare' }, { press: 'primary' }, { press: 'primary' },
  { press: 'primary' }, { settle: 'prepare' },
], evalEnv({
  resolve: [{ after: 0, json: addHappy.resolve }], prepare: [
    { after: 0, json: { success: false, message: 'Barcode is already used.' } },
    { after: 0, json: { success: false, message: 'Barcode is already used.' } },
  ],
}));

const manual = addItemEvaluation();
evaluation('form-flow-add-item-manual', 'Manual Add Item skips the scanner and carries mode manual with no barcode.', manual, [
  { press: 'manualName' }, { set: { key: 'name', value: 'Loose Tomatoes' } }, { press: 'primary' },
  { settle: 'prepare' }, { settle: 'suggest' },
], evalEnv({ prepare: [{ after: 0, json: addHappy.prepare }], suggest: [{ after: 0, json: { ...addHappy.suggest, location: 'frigo' } }] }));

const scanAgain = addItemEvaluation();
evaluation('form-flow-add-item-scan-again', 'Scan Again clears barcode and product linkage, re-arms, and lets a fresh resolve replace it.', scanAgain, [
  { scan: '12345' }, { settle: 'resolve' }, { press: 'scanAgain' }, { tick: 900 }, { scan: '67890' }, { settle: 'resolve' },
], evalEnv({ resolve: [
  { after: 0, json: addHappy.resolve }, { after: 0, json: { ...addHappy.resolve, product: { ...addHappy.resolve.product, id: 84, name: 'Beans' } } },
], prepare: [{ after: 0, json: addHappy.prepare }] }));

const scanAgainManual = addItemEvaluation();
evaluation('form-flow-add-item-scan-again-manual', 'Scan Again followed by a manual name cannot carry result data from the cancelled barcode lookup.', scanAgainManual, [
  { scan: '12345' }, { settle: 'resolve' }, { settle: 'prepare' }, { settle: 'suggest' },
  { press: 'scanAgain' }, { press: 'manualName' }, { set: { key: 'name', value: 'Loose Apples' } },
  { press: 'primary' }, { settle: 'prepare' }, { settle: 'suggest' },
], evalEnv({
  resolve: [{ after: 0, json: addHappy.resolve }], prepare: [
    { after: 0, json: addHappy.prepare }, { after: 0, json: { ...addHappy.prepare, product_fingerprint: 'manual-apples' } },
  ], suggest: [
    { after: 0, json: addHappy.suggest }, { after: 0, json: { ...addHappy.suggest, location: 'frigo' } },
  ],
}));

const firstStatus = addItemEvaluation();
evaluation('form-flow-status-first-match', 'Resolve uses the first matching warning status and a later edit clears the line.', firstStatus, [
  { scan: 'missing' }, { settle: 'resolve' }, { set: { key: 'name', value: 'Manual' } },
], evalEnv({ resolve: [{ after: 0, json: { found: false } }], prepare: [{ after: 0, json: addHappy.prepare }] }));

const unknown = addItemEvaluation();
evaluation('form-flow-suggest-unknown', 'An unknown suggestion succeeds, leaves the default location, and changes no data.', unknown, [
  { scan: '12345' }, { settle: 'resolve' }, { settle: 'prepare' }, { settle: 'suggest' },
], evalEnv({
  resolve: [{ after: 0, json: addHappy.resolve }], prepare: [{ after: 0, json: addHappy.prepare }],
  suggest: [{ after: 0, json: { success: true, location: 'unknown' } }],
}));

const presetsAlso = addItemEvaluation();
evaluation('form-flow-presets-also', 'Choosing a date preset touches expiry and then touches hasExpiry through also.', presetsAlso, [
  { press: 'manualName' }, { set: { key: 'name', value: 'Manual item' } }, { press: 'primary' }, { settle: 'prepare' }, { settle: 'suggest' },
  { press: 'manualDate' }, { press: 'expiryQuick:0' },
], evalEnv({ prepare: [{ after: 0, json: addHappy.prepare }], suggest: [{ after: 0, json: addHappy.suggest }] }));

const exits = addItemEvaluation();
evaluation('form-flow-exit-per-op', 'Exit silently cancels a default operation, then Add requires and accepts confirmation.', exits, [
  { scan: '12345' }, { exit: true, decision: { action: 'close' } }, { settle: 'resolve' }, { reopen: true },
  { scan: '12345' }, { settle: 'resolve' }, { settle: 'prepare' }, { settle: 'suggest' },
  { press: 'primary' }, { capture: 'data:image/jpeg;base64,AAA=' }, { settle: 'readExpiry' },
  { press: 'primary' }, { press: 'primary' }, { exit: true, decision: {
    action: 'confirm', title: 'Stop Waiting?', message: 'The item may still be added.', confirmLabel: 'Stop',
  } }, { exit: true, confirmed: true, decision: { action: 'close' } },
], evalEnv({
  ...Object.fromEntries(Object.entries(addHappy).map(([id, json]) => [id, [{ after: 0, json }]])),
  resolve: [{ after: 0, json: addHappy.resolve }, { after: 0, json: addHappy.resolve }],
}));

const evaluationFiles = await Promise.all(evalCases.map(async entry => {
  const actual = await runEvaluation(entry);
  const file = `form-flow-${entry.name.replace(/^form-flow-/, '')}.json`;
  const destination = path.join(evalDir, file);
  let expected = entry.expected;
  if (process.argv.includes('--record')) {
    expected = { events: entry.expected.events, snapshots: actual };
    writeFileSync(destination, `${JSON.stringify({ ...entry, expected }, null, 2)}\n`);
  } else {
    const recorded = JSON.parse(readFileSync(destination, 'utf8')) as EvaluationCase;
    expected = recorded.expected;
    if (JSON.stringify(actual) !== JSON.stringify(expected.snapshots))
      throw new Error(`${entry.name}: evaluation answer changed; run with --record and review every snapshot.`);
  }
  return file;
}));
for (const file of readdirSync(evalDir))
  if (/^form-flow-.*\.json$/.test(file) && !evaluationFiles.includes(file)) unlinkSync(path.join(evalDir, file));
