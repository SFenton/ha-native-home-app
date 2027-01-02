import { useState } from 'react';
import { Plus } from 'lucide-react';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { FormFlow } from '../../shared/composition/form-flow';
import type { Json } from '../../shared/types';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { ServiceField } from '../pickers/PickerField';
import { TextInput, Switch } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import ValueField from '../expr/ValueField';
import ConditionField from '../expr/ConditionField';
import { SAMPLE_LIMIT } from '../data/samples';
import { FormFlowScopeProvider } from './scope';
import { clearFlowSample, flowSampleVariants, keepFlowSample } from './sampleVariants';
import { HttpRequestPicker } from '../connections/HttpRequestPicker';
import { HttpBody } from '../connections/HttpValues';

const SampleEditor = ({ nodeId, operationId }: { nodeId: string; operationId: string }) => {
  const [variants, setVariants] = useState(() => flowSampleVariants(nodeId, operationId));
  const [name, setName] = useState('Default');
  const [json, setJson] = useState('');
  const [error, setError] = useState<string>();
  const save = () => {
    try {
      const parsed = JSON.parse(json) as Json;
      const next = variants.filter(variant => variant.name !== name).concat({ name: name.trim() || 'Default', json: parsed }).slice(0, 4);
      if (!keepFlowSample(nodeId, operationId, next)) { setError('That sample is larger than 256 KB.'); return; }
      setVariants(next); setJson(''); setError(undefined);
    } catch { setError('Paste valid JSON.'); }
  };
  return <section className="w2-data-section" aria-label="Sample">
    <h3 className="w2-group-title">Sample</h3>
    <p className="w2-caption">{variants.length ? `${variants.length} of 4 variants kept beside the draft.` : 'Paste a canned response for preview. Samples never enter the document.'}</p>
    <div className="w2-picker-row"><span className="w2-row-label">Variant</span>
      <TextInput label="Sample variant name" value={name} maxLength={40} onCommit={setName}/></div>
    <label className="w2-field-row"><span className="w2-row-label">Paste JSON</span>
      <textarea className="w2-grow-text" aria-label="Paste sample JSON" value={json} maxLength={SAMPLE_LIMIT}
        onChange={event => setJson(event.target.value)}/></label>
    {error && <p className="w2-error-text" role="alert">{error}</p>}
    <div className="w2-editor-actions"><button type="button" className="w2-primary" disabled={!json || variants.length >= 4} onClick={save}>Save Sample</button>
      <button type="button" disabled={!variants.length} onClick={() => { clearFlowSample(nodeId, operationId); setVariants([]); }}>Clear Samples</button></div>
    {variants.map(variant => <p key={variant.name} className="w2-chip">{variant.name}</p>)}
  </section>;
};

export default function OperationPage({ draft, flow, nodeId, path }: {
  draft: Draft; flow: FormFlow; nodeId: string; path: EditorPath;
}) {
  const document = useDraftDocument(draft);
  const operation = path.reduce<unknown>((value, key) => value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, document) as FormFlow['operations'] extends readonly (infer T)[] | undefined ? T : never;
  if (!operation) return null;
  const set = (next: typeof operation) => draft.set(replaceAt(draft.get(), path, next));
  const [domain = '', service = ''] = (operation.service ?? '').split('.');
  const capture = new Set<string>();
  for (const step of flow.steps) for (const group of step.groups) for (const field of group.fields) if (field.camera?.type === 'photo')
    for (const action of field.camera.onCapture) if (action.type === 'run') capture.add(action.operation);
  for (const id of capture) for (const next of flow.operations?.find(item => item.id === id)?.then ?? []) capture.add(next);
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section" data-testid="form-flow-operation-page">
      {operation.http ? <><HttpRequestPicker value={operation.http.requestId} onChange={requestId => set({ ...operation, http: { ...operation.http!, requestId } })}/>
        <div className="w2-picker-row"><span className="w2-row-label">HTTP body</span><SelectMenu label="HTTP body" value={operation.http.upload ? 'upload' : operation.http.body ? 'body' : 'none'}
          options={[{ value: 'none', label: 'None' }, { value: 'body', label: 'JSON body' }, ...(capture.has(operation.id) ? [{ value: 'upload', label: 'Photo upload' }] : [])]}
          onChange={kind => { const { body: _body, upload: _upload, ...http } = operation.http!; set({ ...operation, http: kind === 'upload' ? { ...http, upload: true } : kind === 'body' ? { ...http, body: { type: 'literal', value: {} } } : http }); }}/></div>
        {operation.http.body && <HttpBody form value={operation.http.body} onChange={body => { const { body: _body, upload: _upload, ...http } = operation.http!; set({ ...operation, http: { ...http, ...(body ? { body } : {}) } }); }}/>}
        <button type="button" onClick={() => set({ ...operation, http: undefined, service: 'studio.preview_operation' })}>Use a Service</button></> : <>
        <ServiceField domain={domain} service={service} onPick={(nextDomain, nextService) => set({ ...operation, service: `${nextDomain}.${nextService}` })}/>
        <button type="button" onClick={() => set({ ...operation, service: undefined, target: undefined, http: { type: 'http-request', requestId: 'demo-items' } })}>Use an HTTP Request</button></>}
      <div className="w2-picker-row"><span className="w2-row-label">Kind</span>
        <SelectMenu label="Operation kind" value={operation.kind} options={[{ value: 'response', label: 'Response' }, { value: 'fire', label: 'Fire' }]}
          onChange={kind => set({ ...operation, kind: kind as typeof operation.kind })}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Mode</span>
        <SelectMenu label="Operation mode" value={operation.mode} options={[{ value: 'blocking', label: 'Blocking' }, { value: 'background', label: 'Background' }]}
          onChange={mode => set({ ...operation, mode: mode as typeof operation.mode })}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Timeout</span>
        <TextInput label="Timeout seconds" number value={String(operation.timeoutSeconds)} onCommit={raw => {
          const timeoutSeconds = Math.min(operation.http ? 30 : 60, Math.max(1, Number(raw) || 1)); set({ ...operation, timeoutSeconds });
        }}/></div>
      <Switch label="Blocks Submit" checked={Boolean(operation.blocksSubmit)} onChange={blocksSubmit => set({ ...operation, blocksSubmit })}/>
      <ConditionField label="Run When" path={[...path, 'when']} place="show" itemName={operation.id}/>
      <ConditionField label="Fail When" path={[...path, 'failWhen']} place="show" itemName={operation.id}/>
      <ValueField label="Failure Text" path={[...path, 'failureText']} kind="text" itemName={operation.id}/>
      <Switch label="Reuse same input" checked={operation.reuse === 'same-input'} onChange={on => set({ ...operation, reuse: on ? 'same-input' : undefined })}/>
      <TextInput label="Idempotency key" value={operation.idempotencyKey ?? ''} onCommit={idempotencyKey => set({ ...operation, idempotencyKey: idempotencyKey || undefined })}/>
      <SelectMenu label="Then operation" value={operation.then?.[0] ?? ''} options={[{ value: '', label: 'None' }, ...(flow.operations ?? []).filter(item => item.id !== operation.id).map(item => ({ value: item.id, label: item.id }))]} onChange={value => set({ ...operation, then: value ? [value] : undefined })}/>
      <SelectMenu label="Assign draft" value={operation.assign?.[0]?.key ?? ''} options={[{ value: '', label: 'None' }, ...flow.draft.map(item => ({ value: item.key, label: item.key }))]} onChange={key => set({ ...operation, assign: key ? [{ key, policy: 'always', value: { type: 'literal', value: '' } }] : undefined })}/>
      {operation.assign?.[0] && <ValueField label="Assigned value" path={[...path, 'assign', 0, 'value']} kind="text" itemName={operation.id}/>}
      <section className="w2-data-section" aria-label="Data"><h3 className="w2-group-title">Data</h3>
        {operation.data.map((entry, index) => 'key' in entry ? <div key={`${entry.key}-${index}`} className="w2-flow-data-entry">
          <div className="w2-picker-row"><span className="w2-row-label">Key</span>
            <TextInput label={`Data key ${index + 1}`} value={entry.key} maxLength={64} onCommit={key =>
              set({ ...operation, data: operation.data.map((item, at) => at === index && 'key' in item ? { ...item, key } : item) })}/></div>
          {'value' in entry && entry.value !== undefined ? <ValueField label={`Value ${entry.key}`} path={[...path, 'data', index, 'value']} kind="text" itemName={operation.id}/> : null}
          {'draft' in entry && entry.draft !== undefined && <SelectMenu label={`Draft ${entry.key}`} value={entry.draft} options={flow.draft.map(item => ({ value: item.key, label: item.key }))} onChange={draft => set({ ...operation, data: operation.data.map((item, at) => at === index && 'key' in item ? { ...item, draft } : item) })}/>}
          {'uploads' in entry && entry.uploads !== undefined && <SelectMenu label={`Uploads ${entry.key}`} value={entry.uploads} options={flow.steps.flatMap(step => step.groups.flatMap(group => group.fields.filter(field => field.control === 'attachments' && field.id).map(field => ({ value: field.id!, label: field.label }))))} onChange={uploads => set({ ...operation, data: operation.data.map((item, at) => at === index && 'key' in item ? { ...item, uploads } : item) })}/>}
        </div> : <p key={index} className="w2-caption">Pick from {entry.from.operation}</p>)}
        <button type="button" className="w2-expr-add" onClick={() => set({ ...operation, data: [...operation.data,
          { key: 'value', value: { type: 'literal', value: '' } }] })}><Plus size={14} aria-hidden/>Add Data Entry</button>
        <button type="button" onClick={() => set({ ...operation, data: [...operation.data, { key: 'draft', draft: flow.draft[0].key }] })}>Add Draft Entry</button>
        <button type="button" onClick={() => { const field = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields)).find(field => field.control === 'attachments' && field.id); if (field?.id) set({ ...operation, data: [...operation.data, { key: 'uploads', uploads: field.id }] }); }}>Add Uploads Entry</button>
      </section>
      <SampleEditor nodeId={nodeId} operationId={operation.id}/>
    </div>
  </FormFlowScopeProvider>;
}
