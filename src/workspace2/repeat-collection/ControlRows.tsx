import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { Switch, TextInput } from '../editors/controls';
import { SelectField } from '../../ui';
import { clean } from './starters';

export function ControlRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat' || !node.props.layout) return null;
  const props = node.props, fields = document.localState ?? [];
  const options = fields.map(field => ({ value: field.id, label: field.id }));
  const set = (next: RepeatNode['props']) => onChange(replaceAt(document, [...path, 'props'], clean(next) as never), 'repeat-controls');
  const state = (id: string, type: 'string' | 'boolean' | 'choice') => fields.some(field => field.id === id) ? id : id;
  return <><Switch label="Search" checked={Boolean(props.search)} onChange={on => set({ ...props, search: on ? { stateId: fields.find(field => field.type === 'string')?.id ?? 'search', placeholder: 'Search' } : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.search && <><SelectField label="Search field" value={props.search.stateId} options={options} onChange={stateId => set({ ...props, search: { ...props.search!, stateId } })}/><TextInput label="Search placeholder" value={props.search.placeholder} onCommit={placeholder => set({ ...props, search: { ...props.search!, placeholder } })}/><button type="button" onClick={() => { const id = state('search', 'string'); onChange(replaceAt({ ...document, localState: [...fields.filter(field => field.id !== id), { id, type: 'string', initial: '', maxLength: 64 }] }, [...path, 'props'], { ...props, search: { ...props.search!, stateId: id }, noMatchText: props.noMatchText ?? 'No matches' } as never), 'repeat-search'); }}>Create a search field</button></>}
    <Switch label="Filters" checked={Boolean(props.filters)} onChange={on => set({ ...props, filters: on ? [{ stateId: fields.find(field => field.type === 'boolean' || field.type === 'choice')?.id ?? 'filter', label: 'Filter' }] : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.filters?.map((filter, index) => <SelectField key={index} label="Filter field" value={filter.stateId} options={options} onChange={stateId => set({ ...props, filters: props.filters!.map((entry, at) => at === index ? { ...entry, stateId } : entry) })}/>)}
    <Switch label="Sort" checked={Boolean(props.sort)} onChange={on => set({ ...props, sort: on ? { stateId: fields.find(field => field.type === 'choice')?.id ?? 'sort', label: 'Sort' } : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.sort && <><SelectField label="Sort field" value={props.sort.stateId} options={options} onChange={stateId => set({ ...props, sort: { ...props.sort!, stateId } })}/><Switch label="Reverse sort" checked={Boolean(props.sort.reverse)} onChange={on => set({ ...props, sort: { ...props.sort!, reverse: on ? { stateId: fields.find(field => field.type === 'boolean')?.id ?? 'reverse', label: 'Reverse' } : undefined } })}/></>}
    {(props.search || props.filters || props.sort) && <><TextInput label="No matches text" value={props.noMatchText ?? ''} onCommit={noMatchText => set({ ...props, noMatchText })}/><TextInput label="Reset text" value={props.resetLabel ?? 'Reset'} onCommit={resetLabel => set({ ...props, resetLabel })}/></>}
  </>;
}
