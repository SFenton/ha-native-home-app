import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8'));
const names = ['viewer-name', 'tab-badges', 'form-flow-options-from-pipeline-records', 'form-flow-options-from-pipeline-value'];
const literal = (value: string | number) => ({ type: 'literal', value });
const source = (output: 'records' | 'scalar') => ({ id: 'choices', kind: 'model', model: 'pipeline@1', inputs: { title: 'Choices', parameters: [], request: { type: 'none', value: literal(output === 'records' ? [{ id: 'a' }] as never : 'a') }, steps: [], output: output === 'records' ? { kind: 'records', max: 10 } : { kind: 'scalar' }, schema: output === 'records' ? { kind: 'array', of: { kind: 'object', fields: { id: { shape: { kind: 'string' } } } } } : { kind: 'string' } } });
const cases: { name: string; reject?: boolean; edit: (doc: any) => void }[] = [
  { name: 'viewer-name', edit: doc => { doc.pages[2].components[0].props.value = { type: 'expr', value: { type: 'viewer', field: 'name' } }; } },
  { name: 'tab-badges', edit: doc => { doc.localState = [{ id: 'tabs', type: 'choice', initial: 'one', options: [{ id: 'one', label: 'One' }, { id: 'two', label: 'Two' }] }]; doc.pages[2].components = [{ id: 'tabs', title: 'Tabs', type: 'local-tabs', layout: { span: 1 }, props: { stateId: 'tabs', transition: 'canonical-swap@1' }, tabs: [{ id: 'one', label: 'One', children: [], badge: { type: 'value', value: literal('NEW') } }, { id: 'two', label: 'Two', children: [] }] }]; } },
  { name: 'form-flow-options-from-pipeline-records', edit: doc => { doc.dataSources.push(source('records')); doc.pages[2].components = [form('choices')]; } },
  { name: 'form-flow-options-from-pipeline-value', reject: true, edit: doc => { doc.dataSources.push(source('scalar')); doc.pages[2].components = [form('choices')]; } },
];
function form(providerId: string) {
  return { id: 'form', title: 'Form', type: 'form', layout: { span: 1 }, props: { flow: {
    draft: [{ key: 'choice', kind: 'choice', optionsFrom: { from: { type: 'records', providerId }, valuePath: ['id'], loadingText: 'Loading', emptyText: 'Empty', errorText: 'Error' } }],
    steps: [{ id: 'details', groups: [{ id: 'main', fields: [{ key: 'choice', label: 'Choice', control: 'choice' }] }], primary: { label: literal('Save'), do: [{ type: 'submit' }] } }],
    operations: [{ id: 'save', kind: 'fire', service: 'script.demo_save', data: [], timeoutSeconds: 5, mode: 'blocking', failureText: literal('Unable') }],
    submit: { operation: 'save', done: { mode: 'dismiss', title: literal('Done') } },
  } } };
}
for (const entry of cases) {
  const draft = structuredClone(base);
  entry.edit(draft.document);
  let issue;
  try { draft.capabilities = compileCompositionDocument(draft.document).capabilities; } catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    issue = error.issues[0];
    if (entry.reject) draft.capabilities = [...new Set([...draft.capabilities, 'sh.pipeline@1', 'sh.form-flow@1', 'sh.form@1', 'sh.form-flow-fields@1'])].sort();
  }
  if (entry.reject && issue?.code !== 'binding_type') throw new Error(`Expected binding_type, got ${JSON.stringify(issue)}`);
  if (!entry.reject && issue) throw new Error(`${entry.name}: ${JSON.stringify(issue)}`);
  if (entry.reject) {
    const expected = '/document/pages/2/components/0/props/flow/draft/0/optionsFrom/from/providerId';
    if (issue?.pointer !== expected) throw new Error(`Expected ${expected}, got ${issue?.pointer}`);
  }
  const file = `${entry.reject ? 'reject' : 'accept'}/${entry.name}.json`;
  writeFileSync(path.join(root, file), `${JSON.stringify(draft)}\n`);
  index.cases = index.cases.filter((item: { file: string }) => item.file !== file);
  index.cases.push({ file, outcome: entry.reject ? 'reject' : 'accept', note: `W19 generic contract case ${entry.name}`, ...(issue ? { issue: { code: issue.code, pointer: issue.pointer } } : {}) });
}
index.cases = index.cases.filter((item: { file: string }) => !names.includes(path.basename(item.file, '.json')) || cases.some(entry => item.file === `${entry.reject ? 'reject' : 'accept'}/${entry.name}.json`));
writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
