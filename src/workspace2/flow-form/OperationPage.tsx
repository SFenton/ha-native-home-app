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
  const [domain = '', service = ''] = operation.service.split('.');
  return <FormFlowScopeProvider flow={flow} nodeId={nodeId}>
    <div className="w2-editor-section" data-testid="form-flow-operation-page">
      <ServiceField domain={domain} service={service} onPick={(nextDomain, nextService) =>
        set({ ...operation, service: `${nextDomain}.${nextService}` })}/>
      <div className="w2-picker-row"><span className="w2-row-label">Kind</span>
        <SelectMenu label="Operation kind" value={operation.kind} options={[{ value: 'response', label: 'Response' }, { value: 'fire', label: 'Fire' }]}
          onChange={kind => set({ ...operation, kind: kind as typeof operation.kind })}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Mode</span>
        <SelectMenu label="Operation mode" value={operation.mode} options={[{ value: 'blocking', label: 'Blocking' }, { value: 'background', label: 'Background' }]}
          onChange={mode => {
            const nextMode = mode as typeof operation.mode;
            if (nextMode === 'background') {
              const { exitWhileBusy: _exitWhileBusy, ...withoutExitWhileBusy } = operation;
              set({ ...withoutExitWhileBusy, mode: nextMode });
            } else set({ ...operation, mode: nextMode });
          }}/></div>
      <div className="w2-picker-row"><span className="w2-row-label">Timeout</span>
        <TextInput label="Timeout seconds" number value={String(operation.timeoutSeconds)} onCommit={raw => {
          const timeoutSeconds = Math.min(60, Math.max(1, Number(raw) || 1)); set({ ...operation, timeoutSeconds });
        }}/></div>
      {operation.busyText
        ? <ValueField label="Busy Text" path={[...path, 'busyText']} kind="text" itemName={operation.id}/>
        : <div className="w2-picker-row"><span className="w2-row-label">Busy Text</span><button type="button" className="w2-expr-add"
            aria-label="Add Busy Text" onClick={() => set({ ...operation, busyText: { type: 'literal', value: 'Working...' } })}>Add Text</button></div>}
      {operation.mode === 'blocking' && <div className="w2-picker-row"><span className="w2-row-label">Exit While Busy</span>
        <SelectMenu label="Exit While Busy" value={operation.exitWhileBusy ?? 'inherit'}
          options={[{ value: 'inherit', label: 'Use Flow Default' }, { value: 'cancel', label: 'Cancel' }, { value: 'confirm', label: 'Confirm' }]}
          onChange={exitWhileBusy => {
            if (exitWhileBusy === 'inherit') {
              const { exitWhileBusy: _exitWhileBusy, ...withoutExitWhileBusy } = operation; set(withoutExitWhileBusy);
            } else {
              let nextDoc = replaceAt(draft.get(), path, { ...operation, exitWhileBusy: exitWhileBusy as 'cancel' | 'confirm' });
              if (exitWhileBusy === 'confirm' && !flow.exit?.confirm && path.length >= 2) {
                const flowPath = path.slice(0, -2);
                nextDoc = replaceAt(nextDoc, [...flowPath, 'exit'], {
                  whileBusy: flow.exit?.whileBusy ?? 'cancel',
                  ...flow.exit,
                  confirm: { title: 'Stop Waiting?', message: 'The operation may still finish.', confirmLabel: 'Stop' },
                });
              }
              draft.set(nextDoc);
            }
          }}/></div>}
      <Switch label="Blocks Submit" checked={Boolean(operation.blocksSubmit)} onChange={blocksSubmit => set({ ...operation, blocksSubmit })}/>
      <ConditionField label="Run When" path={[...path, 'when']} place="show" itemName={operation.id}/>
      <ConditionField label="Fail When" path={[...path, 'failWhen']} place="show" itemName={operation.id}/>
      <ValueField label="Failure Text" path={[...path, 'failureText']} kind="text" itemName={operation.id}/>
      <section className="w2-data-section" aria-label="Data"><h3 className="w2-group-title">Data</h3>
        {operation.data.map((entry, index) => 'key' in entry ? <div key={`${entry.key}-${index}`} className="w2-flow-data-entry">
          <div className="w2-picker-row"><span className="w2-row-label">Key</span>
            <TextInput label={`Data key ${index + 1}`} value={entry.key} maxLength={64} onCommit={key =>
              set({ ...operation, data: operation.data.map((item, at) => at === index && 'key' in item ? { ...item, key } : item) })}/></div>
          <ValueField label={`Value ${entry.key}`} path={[...path, 'data', index, 'value']} kind="text" itemName={operation.id}/>
        </div> : <p key={index} className="w2-caption">Pick from {entry.from.operation}</p>)}
        <button type="button" className="w2-expr-add" onClick={() => set({ ...operation, data: [...operation.data,
          { key: 'value', value: { type: 'literal', value: '' } }] })}><Plus size={14} aria-hidden/>Add Data Entry</button>
      </section>
      <SampleEditor nodeId={nodeId} operationId={operation.id}/>
    </div>
  </FormFlowScopeProvider>;
}
