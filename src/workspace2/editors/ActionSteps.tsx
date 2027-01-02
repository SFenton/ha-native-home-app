import type { Draft } from './draft';
import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { Json } from '../../shared/types';
import type { Operand } from '../../shared/composition/schema';
import JsonBlock from './JsonBlock';
import { UndoFields } from './UndoFields';
import { LabeledRow, TextInput } from './controls';
import { PlainSelect } from '../../ui';
import { HttpRequestPicker } from '../connections/HttpRequestPicker';
import { HttpBody, HttpOperands, HttpValues } from '../connections/HttpValues';

export function ActionSteps({ draft, path }: { draft: Draft; path: EditorPath }) {
  const action = valueAt(draft.get(), path) as { steps: Json[]; undo?: Json };
  const update = (steps: Json[]) => draft.set(replaceAt(draft.get(), [...path, 'steps'], steps));
  const edit = (index: number, next: Json) => update(action.steps.map((step, i) => i === index ? next : step));
  const move = (index: number, by: number) => { const next = [...action.steps], [step] = next.splice(index, 1); next.splice(index + by, 0, step); update(next); };
  const fresh = (type: string): Json => type === 'call-service' ? { type, domain: 'light', service: 'turn_on' } : type === 'http-request' ? { type, requestId: 'demo-items', params: {} } : type === 'set-local' ? { type, stateId: '', value: { type: 'boolean', value: true } } : type === 'confirm' ? { type, style: 'alert', title: 'Continue?', confirmLabel: 'Continue', cancelLabel: 'Cancel', destructive: false } : type === 'choose-sheet' ? { type, title: 'Choose', cancelLabel: 'Cancel', options: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }] } : type === 'refresh' ? { type, target: { sourceId: '' } } : type === 'capture' ? { type, id: 'capture', value: { type: 'object', fields: {} } } : type === 'show' ? { type, optimistic: [] } : { type, action: { type: 'back' } };
  return <div className="w2-editor-section" data-testid="action-steps">
    {action.steps.map((value, index) => {
      const step = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      const type = typeof step.type === 'string' ? step.type : 'call-service';
      const params = step.params && typeof step.params === 'object' && !Array.isArray(step.params) ? step.params as Record<string, Operand> : {};
      const body = step.body && typeof step.body === 'object' && !Array.isArray(step.body) && typeof step.body.type === 'string' ? step.body as { type: string } : undefined;
      const field = (key: string, label: string) => <LabeledRow label={label}><TextInput label={label} value={typeof step[key] === 'string' ? step[key] : ''} onCommit={next => { const changed = { ...step }; if (next) changed[key] = next; else delete changed[key]; edit(index, changed); }}/></LabeledRow>;
      return <section key={index} className="w2-editor-section"><LabeledRow label={`Step ${index + 1}`}><PlainSelect label={`Step ${index + 1} type`} value={type} options={['call-service', 'http-request', 'set-local', 'confirm', 'choose-sheet', 'capture', 'refresh', 'show', 'navigate'].map(type => ({ value: type, label: type }))} onChange={next => edit(index, fresh(next))}/></LabeledRow>
        {field('id', 'Step ID')}{type === 'call-service' && <>{field('domain', 'Domain')}{field('service', 'Service')}</>}{type === 'set-local' && field('stateId', 'Local State')}{(type === 'confirm' || type === 'choose-sheet') && field('title', 'Title')}
        {type === 'http-request' && <><HttpRequestPicker value={typeof step.requestId === 'string' ? step.requestId : ''} onChange={requestId => edit(index, { ...step, requestId })}/><HttpOperands label="Parameters (operand JSON)" value={params} onChange={params => edit(index, { ...step, params })}/><HttpBody value={body} onChange={body => { const changed = { ...step }; if (body) changed.body = body; else delete changed.body; edit(index, changed); }}/><HttpValues array label="Refresh flows (IDs)" value={Array.isArray(step.refresh) ? step.refresh : []} onChange={refresh => edit(index, { ...step, refresh })}/></>}
        <div><button type="button" disabled={index === 0} onClick={() => move(index, -1)}>Move up</button> <button type="button" disabled={index === action.steps.length - 1} onClick={() => move(index, 1)}>Move down</button> <button type="button" disabled={action.steps.length <= 1} onClick={() => update(action.steps.filter((_, i) => i !== index))}>Remove step</button></div>
      </section>;
    })}
    <button type="button" disabled={action.steps.length >= 16} onClick={() => update([...action.steps, fresh('call-service')])}>Add Step</button>
    <JsonBlock label="Steps as JSON" value={action.steps} onChange={steps => { if (Array.isArray(steps)) update(steps); }} validate={value => Array.isArray(value) && value.length > 0 && value.length <= 16 ? undefined : 'Add between 1 and 16 steps.'}/><UndoFields draft={draft} path={path}/>
  </div>;
}
