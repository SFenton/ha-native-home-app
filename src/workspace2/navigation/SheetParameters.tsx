import { useState } from 'react';
import type { CompositionDocument } from '../../shared/composition/schema';
import type { PresentParameter } from '../../shared/composition/present-action';
import type { Json } from '../../shared/types';
import { TextInput } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';

type Parameters = NonNullable<CompositionDocument['modals'][number]['parameters']>;
const types = ['string','number','boolean','entity-id','record','list'] as const;
const fresh = (parameters: Parameters) => { let index = 1; while (Object.hasOwn(parameters, `parameter${index}`)) index++; return `parameter${index}`; };
const decode = (text: string): Json | undefined => { try { return JSON.parse(text) as Json; } catch { return undefined; } };
const words = (value: Json | undefined) => value === undefined ? '' : JSON.stringify(value);

function rewrite(value: Json, change: (object: Record<string, Json>, scope: boolean) => void, scope = false): Json {
  if (Array.isArray(value)) return value.map(item => rewrite(item, change, scope));
  if (!value || typeof value !== 'object') return value;
  const object = value as Record<string, Json>;
  change(object, scope);
  return Object.fromEntries(Object.entries(object).map(([key, item]) => [key, rewrite(item, change, scope)]));
}
export function changeParameter(document: CompositionDocument, modalId: string, oldName: string, newName?: string): CompositionDocument {
  const rename = (object: Record<string, Json>, key: string) => {
    const items = object[key];
    if (items && typeof items === 'object' && !Array.isArray(items) && Object.hasOwn(items, oldName)) {
      const next = { ...items } as Record<string, Json>;
      const value = next[oldName]; delete next[oldName]; if (newName) next[newName] = value;
      object[key] = next;
    }
  };
  const owners = new Set<string>();
  const levels = document.levels ?? [];
  const modal = document.modals.find(item => item.id === modalId);
  if (modal) {
    const collect = (value: Json): void => {
      if (Array.isArray(value)) { value.forEach(collect); return; }
      if (!value || typeof value !== 'object') return;
      const object = value as Record<string, Json>;
      if (object.type === 'push' && typeof object.pageId === 'string' && levels.some(level => level.id === object.pageId) && !owners.has(object.pageId)) {
        owners.add(object.pageId); const level = levels.find(level => level.id === object.pageId); if (level) collect(level as unknown as Json);
      }
      Object.values(object).forEach(collect);
    };
    collect(modal as unknown as Json);
  }
  const result = rewrite(document as unknown as Json, (object, scope) => {
    if (object.type === 'present' && object.modalId === modalId) rename(object, 'arguments');
    if (scope && object.type === 'present-arg' && object.name === oldName) {
      if (newName) object.name = newName; else delete object.name;
    }
  }) as unknown as CompositionDocument;
  const scope = (value: Json) => rewrite(value, object => {
    if (object.type === 'present-arg' && object.name === oldName) { if (newName) object.name = newName; else delete object.name; }
  }, true);
  result.modals = result.modals.map(item => item.id === modalId ? scope(item as unknown as Json) as unknown as typeof item : item);
  if (result.levels) result.levels = result.levels.map(item => owners.has(item.id) ? scope(item as unknown as Json) as unknown as typeof item : item);
  const target = result.modals.find(item => item.id === modalId);
  if (target) rename(target as unknown as Record<string, Json>, 'parameters');
  return result;
}

export default function SheetParameters({ document, modalId, onChange }: { document: CompositionDocument; modalId: string; onChange: (document: CompositionDocument) => void }) {
  const modal = document.modals.find(item => item.id === modalId);
  const parameters = modal?.parameters ?? {};
  const [error, setError] = useState('');
  if (!modal) return null;
  const save = (next: Parameters) => onChange({ ...document, modals: document.modals.map(item => item.id === modalId ? { ...item, parameters: next } : item) });
  const patch = (name: string, next: PresentParameter) => save({ ...parameters, [name]: next });
  const remove = (name: string) => {
    const next = changeParameter(document, modalId, name);
    const found = next.modals.find(item => item.id === modalId)!;
    const { [name]: _old, ...rest } = found.parameters ?? {};
    onChange({ ...next, modals: next.modals.map(item => item.id === modalId ? { ...item, parameters: rest } : item) });
  };
  return <section className="w2-group w2-data-section" aria-label="Parameters"><h3 className="w2-group-title">Parameters</h3>
    {Object.entries(parameters).map(([name, parameter]) => <div key={name} className="w2-picker-row" data-stacked>
      <TextInput label="Name" value={name} onCommit={value => {
        if (value === name) return;
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(value) || Object.hasOwn(parameters, value)) { setError('Use a unique parameter name, up to 32 characters.'); return; }
        setError(''); onChange(changeParameter(document, modalId, name, value));
      }}/>
      <TextInput label="Label" value={parameter.label ?? ''} onCommit={label => patch(name, { ...parameter, label: label || undefined })}/>
      <SelectMenu label="Type" value={parameter.type} options={types.map(value => ({ value, label: value }))} onChange={value => {
        const type = types.find(type => type === value)!;
        const { shape, ...rest } = parameter;
        patch(name, { ...rest, type, ...(type === 'record' ? { shape: { kind: 'object', fields: {} } } : type === 'list' ? { shape: { kind: 'array', of: { kind: 'any' } } } : {}) });
      }}/>
      <label><input type="checkbox" checked={Boolean(parameter.optional)} onChange={event => patch(name, { ...parameter, optional: event.target.checked ? true : undefined, default: undefined })}/>Optional</label>
      {(['default','sample'] as const).map(key => <TextInput key={key} label={key === 'default' ? 'Default' : 'Sample'} value={words(parameter[key])} onCommit={text => {
        if (!text) { patch(name, { ...parameter, [key]: undefined }); return; }
        const value = decode(text);
        if (value === undefined) { setError('Use a JSON value.'); return; }
        setError(''); patch(name, { ...parameter, [key]: value, ...(key === 'default' ? { optional: undefined } : {}) });
      }}/>)}
      {(parameter.type === 'record' || parameter.type === 'list') && <TextInput label="Shape" value={words(parameter.shape)} onCommit={text => {
        const value = decode(text);
        if (!value || typeof value !== 'object' || Array.isArray(value) || value.kind !== (parameter.type === 'record' ? 'object' : 'array')) { setError('Use a matching Shape object.'); return; }
        setError(''); patch(name, { ...parameter, shape: value as PresentParameter['shape'] });
      }}/>}
      <button type="button" onClick={() => remove(name)}>Remove {parameter.label ?? name}</button>
    </div>)}
    {error && <p className="w2-error-text" role="alert">{error}</p>}
    <button type="button" disabled={Object.keys(parameters).length >= 16} onClick={() => save({ ...parameters, [fresh(parameters)]: { type: 'string' } })}>Add Parameter</button>
  </section>;
}
