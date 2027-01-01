import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormFlow, FormFlowDraftKey } from '../../shared/composition/form-flow';
import { SelectMenu } from '../SelectMenu';
import { addDraftKey, deleteDraftKey, renameDraftKey } from './flowModel';
import { TextInput, Switch } from '../editors/controls';

export default function DraftList({ flow, onChange, onError }: {
  flow: FormFlow; onChange: (next: FormFlow) => void; onError: (message: string) => void;
}) {
  const [renaming, setRenaming] = useState<string>();
  const rename = (previous: string, next: string) => {
    try { onChange(renameDraftKey(flow, previous, next)); }
    catch (error) { onError(error instanceof Error ? error.message : 'That draft key cannot be changed.'); }
    setRenaming(undefined);
  };
  return <section className="w2-group" aria-label="Draft Keys">
    <h3 className="w2-group-title">Draft Keys</h3>
    <div className="w2-data-section">{flow.draft.map(item => {
      const removed = deleteDraftKey(flow, item.key);
      return <div key={item.key} className="w2-disclosure w2-flow-draft-row">
        <div className="w2-picker-row" data-field-key={item.key}>
          <input aria-label={`Draft key ${item.key}`} defaultValue={item.key}
            onFocus={() => setRenaming(item.key)} onBlur={event => event.target.value !== item.key && rename(item.key, event.target.value)}
            key={`${item.key}-${renaming === item.key ? 'editing' : 'idle'}`}/>
          <SelectMenu label={`Kind for ${item.key}`} value={item.kind}
            options={(['text', 'number', 'boolean', 'date', 'time', 'choice', 'string-list', 'weekdays', 'records'] as const).map(value => ({ value, label: value }))}
            onChange={kind => onChange({ ...flow, draft: flow.draft.map(entry =>
              entry.key === item.key ? { ...entry, kind: kind as FormFlowDraftKey['kind'] } : entry) })}/>
          <button type="button" className="w2-icon-button" aria-label={`Delete draft key ${item.key}`}
            title={removed.uses.length ? `Used by: ${removed.uses.map(use => use.path).join(', ')}` : `Delete ${item.key}`}
            disabled={removed.uses.length > 0} onClick={() => onChange(removed.flow)}><Trash2 size={16} aria-hidden/></button>
        </div>
        {item.kind === 'choice' && <textarea aria-label={`Options for ${item.key}`} value={(item.options ?? []).map(option => `${option.value}:${option.label}`).join('\n')} onChange={event => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, options: event.target.value.split('\n').filter(Boolean).map(line => { const [value, ...label] = line.split(':'); return { value, label: label.join(':') || value }; }) } : entry) })}/>}
        {item.kind === 'records' && <textarea aria-label={`Row fields for ${item.key}`} value={(item.fields ?? []).map(field => `${field.key}:${field.kind}`).join('\n')} onChange={event => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, maxItems: entry.maxItems ?? 10, fields: event.target.value.split('\n').filter(Boolean).map(line => { const [key, kind] = line.split(':'); return { key, kind: (kind ?? 'text') as 'text' }; }) } : entry) })}/>}
        {['string-list', 'records', 'weekdays'].includes(item.kind) && <><TextInput label={`Minimum items ${item.key}`} number value={String(item.minItems ?? 0)} onCommit={value => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, minItems: Number(value) } : entry) })}/><TextInput label={`Maximum items ${item.key}`} number value={String(item.maxItems ?? (item.kind === 'records' ? 10 : 20))} onCommit={value => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, maxItems: Number(value) } : entry) })}/></>}
        {item.kind === 'string-list' && <TextInput label={`Item length ${item.key}`} number value={String(item.itemMaxLength ?? 200)} onCommit={value => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, itemMaxLength: Number(value) } : entry) })}/>}
        {item.kind === 'choice' && <><Switch label={`Dynamic options ${item.key}`} checked={Boolean(item.optionsFrom)} onChange={on => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key ? { ...entry, optionsFrom: on ? { from: { type: 'records', providerId: 'records-example' }, valuePath: ['id'], labelPath: ['name'], loadingText: 'Loading', emptyText: 'Empty', errorText: 'Unavailable' } : undefined } : entry) })}/>{item.optionsFrom && <><TextInput label={`Options provider ${item.key}`} value={item.optionsFrom.from.type === 'records' ? item.optionsFrom.from.providerId : item.optionsFrom.from.sourceId} onCommit={value => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key && entry.optionsFrom ? { ...entry, optionsFrom: { ...entry.optionsFrom, from: entry.optionsFrom.from.type === 'records' ? { type: 'records', providerId: value } : { ...entry.optionsFrom.from, sourceId: value } } } : entry) })}/><TextInput label={`Options value path ${item.key}`} value={item.optionsFrom.valuePath?.join('.') ?? ''} onCommit={value => onChange({ ...flow, draft: flow.draft.map(entry => entry.key === item.key && entry.optionsFrom ? { ...entry, optionsFrom: { ...entry.optionsFrom, valuePath: value.split('.').filter(Boolean) } } : entry) })}/></>}</>}
        {removed.uses.length > 0 && <p className="w2-caption">Used by {removed.uses.length} {removed.uses.length === 1 ? 'field or expression' : 'fields and expressions'}.</p>}
      </div>;
    })}</div>
    <button type="button" className="w2-expr-add" onClick={() => onChange(addDraftKey(flow))}><Plus size={14} aria-hidden/>Add Draft Key</button>
  </section>;
}
