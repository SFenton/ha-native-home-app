import { readFileSync, writeFileSync } from 'node:fs';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { runEvaluation } from './form-flow-evaluation-runner';
const root = 'contract/corpus/';
const read = (file: string) => JSON.parse(readFileSync(root + file, 'utf8'));
const write = (file: string, value: unknown) => writeFileSync(root + file, JSON.stringify(value, file.startsWith('evaluation/') || file === 'index.json' ? null : undefined, file.startsWith('evaluation/') || file === 'index.json' ? 2 : undefined) + '\n');
const base = () => read('accept/form-flow-minimal.json');
const literal = (value: unknown) => ({ type: 'literal', value });
const flow = (value: any) => value.document.pages[2].components[0].props.flow;
const place = (name: string, outcome: string, note: string, extra = {}) => ({ file: `${outcome}/${name}.json`, outcome, note, ...extra });
const index = read('index.json');
const add = (name: string, outcome: string, note: string, value: any, extra = {}) => {
  if (outcome === 'accept') value.capabilities = compileCompositionDocument(value.document).capabilities;
  write(`${outcome}/${name}.json`, value);
  if (!index.cases.some((item: any) => item.file === `${outcome}/${name}.json`)) index.cases.push(place(name, outcome, note, extra));
};
const form = base(); const f = flow(form);
f.draft = [{ key: 'title', kind: 'text' }, { key: 'days', kind: 'weekdays' }, { key: 'tags', kind: 'string-list' }, { key: 'time', kind: 'time' }, { key: 'rows', kind: 'records', maxItems: 4, fields: [{ key: 'time', kind: 'time' }] }, { key: 'choice', kind: 'choice', options: [{ value: 'one', label: 'One' }], optionsFrom: { from: { type: 'source', sourceId: 'source-entity', path: ['attributes', 'choices'] }, loadingText: 'Loading', emptyText: 'Empty', errorText: 'Unavailable' } }];
f.initialValues = { title: literal('Example') };
f.steps[0].groups[0].fields = [{ key: 'days', label: 'Days', control: 'weekday-select' }, { key: 'tags', label: 'Tags', control: 'string-list', list: { addLabel: 'Add' } }, { key: 'time', label: 'Time', control: 'time' }, { key: 'rows', label: 'Rows', control: 'repeating-group', repeat: { itemTitle: 'Row {n}', addLabel: 'Add Row', removeLabel: 'Remove', fields: [{ key: 'time', label: 'Row time', control: 'time' }] } }, { key: 'choice', label: 'Choice', control: 'choice' }, { id: 'files', label: 'Files', control: 'attachments', attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', operation: 'upload' } }];
f.operations[0].data = [{ key: 'days', draft: 'days', as: 'csv' }];
f.operations.push({ id: 'upload', kind: 'response', http: { type: 'http-request', requestId: 'demo-items', upload: true }, data: [], timeoutSeconds: 10, mode: 'blocking', failureText: literal('Failed') });
add('form-flow-v2-fields', 'accept', 'Structured form fields and whole draft data compile.', form);
const uploads = base(); const uf = flow(uploads); uf.steps[0].groups[0].fields.push({ id: 'files', label: 'Files', control: 'attachments', attachments: { sources: ['files'], accept: ['image/*'], maxFiles: 3, maxFileBytes: 1024, addLabel: 'Add', operation: 'upload' } }); uf.operations.push({ id: 'upload', kind: 'response', http: { type: 'http-request', requestId: 'demo-items', upload: true }, data: [], timeoutSeconds: 10, mode: 'blocking', failureText: literal('Failed') }); uf.operations[0].data.push({ key: 'files', uploads: 'files' }); add('form-flow-v2-attachments', 'accept', 'Attachments upload during Submit and emit a list.', uploads);
const schedule = base(); schedule.document.pages[2].components[0] = { id: 'schedule', title: 'Schedule', type: 'schedule-editor', layout: { span: 1 }, props: { storage: 'json', json: { value: { type: 'source', sourceId: 'source-entity', path: ['attributes', 'schedule'] }, saveAction: { type: 'call-service', domain: 'input_text', service: 'set_value', data: { type: 'object', fields: { value: { type: 'control' } } } } }, timeMode: 'point', grouping: 'weekday', copyToDays: { label: 'Copy to Days', existing: 'keep' }, labels: { add: 'Add', empty: 'Empty', loading: 'Loading', readOnly: 'Read only', activeSuffix: 'Active', newTitle: 'New', editTitle: 'Edit', deleteConfirm: 'Delete', nameLabel: 'Name' }, defaults: { label: 'Entry', days: ['monday'], time: '07:00' }, fields: [], summary: [] } };
add('schedule-editor-v2-json', 'accept', 'A JSON schedule uses point entries and weekday grouping.', schedule);
for (const kind of ['color-picker', 'text-submit', 'time-picker', 'date-picker', 'slider', 'button']) {
  const bound = base(); const call = { type: 'call-service', domain: 'light', service: 'turn_on', data: { type: 'object', fields: { value: { type: 'control' } } } };
  const props: any = { kind, unavailableText: 'Unavailable' };
  if (kind === 'color-picker') props.color = { channels: [{ mode: 'rgb', value: { type: 'source', sourceId: 'source-entity', path: ['attributes', 'rgb_color'] }, action: call }], presets: [{ id: 'amber', label: 'Amber', mode: 'rgb', value: [255, 170, 60] }] };
  if (kind === 'text-submit') props.input = { submitLabel: 'Send', maxLength: 100 };
  if (kind === 'time-picker' || kind === 'date-picker') props.value = literal(kind === 'time-picker' ? '07:00' : '2027-01-01');
  if (kind === 'slider') { props.value = literal(0.3); props.range = { min: 0, max: 1, step: 0.1 }; props.ticks = { interval: 0.1 }; }
  if (kind === 'button') props.holdRepeat = { initialDelayMs: 400, repeatIntervalMs: 200 };
  bound.document.pages[2].components[0] = { id: `bound-${kind}`, title: 'Control', type: 'bound-control', layout: { span: 1 }, props, ...(kind === 'color-picker' ? {} : { action: kind === 'button' ? { type: 'call-service', domain: 'light', service: 'turn_on' } : call }) };
  add(`bound-v2-${kind}`, 'accept', `The ${kind} bound input compiles.`, bound);
}
const combined = base(); combined.document.pages[2].components = ['button', 'text-submit', 'time-picker', 'date-picker', 'slider'].map(kind => read(`accept/bound-v2-${kind}.json`).document.pages[2].components[0]); add('bound-v2-inputs', 'accept', 'Hold, text, time, date and decimal slider in one page.', combined);
const reject = base(); flow(reject).operations[0].data = [{ key: 'bad', value: literal('x'), draft: 'title' }];
add('form-flow-v2-data-exclusive', 'reject', 'Value and draft cannot coexist on one data entry.', reject, { issue: { code: 'invalid_combination', pointer: '/document/pages/2/components/0/props/flow/operations/0/data/0/key' } });
const evaluation = { format: 1, name: 'form-flow-v2-fields', note: 'A structured form stores whole values and emits CSV days.', subject: { formflow: f }, env: { clock: '2027-01-01T12:00:00', sources: {}, responses: {} }, expected: { events: [{ set: { key: 'days', value: ['monday', 'sunday'] } }, { set: { key: 'tags', value: ['one', 'two'] } }], snapshots: [] } };
evaluation.expected.snapshots = await runEvaluation(evaluation as never);
write('evaluation/form-flow-v2-fields.json', evaluation);
write('index.json', index);
