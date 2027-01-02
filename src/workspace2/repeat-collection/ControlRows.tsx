import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { RepeatNode } from '../../shared/composition/schema';
import { useRows } from '../rows';
import { Switch, TextInput } from '../editors/controls';
import { SelectField } from '../../ui';
import { clean } from './starters';
import { flowById } from '../data/flow';
import type { Shape } from '../../shared/composition/pipeline';

export function searchWhere(props: RepeatNode['props'], field: string | undefined, id: string) {
  if (!field) return props.where;
  const predicate = { type: 'any' as const, of: [{ type: 'compare' as const, op: 'eq' as const, left: { type: 'text' as const, op: 'trim' as const, of: { type: 'read' as const, from: { type: 'local-state' as const, stateId: id }, as: 'string' as const, missing: 'unavailable' as const } }, right: { type: 'literal' as const, value: '' } }, { type: 'compare' as const, op: 'eq' as const, left: { type: 'text' as const, op: 'contains' as const, of: { type: 'text' as const, op: 'lower' as const, of: { type: 'item' as const, path: [field] } }, search: { type: 'text' as const, op: 'lower' as const, of: { type: 'read' as const, from: { type: 'local-state' as const, stateId: id }, as: 'string' as const, missing: 'unavailable' as const } } }, right: { type: 'literal' as const, value: true } }] };
  return props.where ? { type: 'all' as const, of: [props.where, predicate] } : predicate;
}
export function searchField(shape: Shape | undefined): string | undefined {
  const item = shape && typeof shape === 'object' && 'kind' in shape && shape.kind === 'array' ? shape.of : undefined;
  const text = (shape: Shape | undefined): boolean => shape?.kind === 'string' || shape?.kind === 'union' && shape.of.some(member => member.kind === 'string');
  return item && typeof item === 'object' && 'kind' in item && item.kind === 'object' ? ['title', 'name', 'label', 'id'].find(name => text(item.fields[name]?.shape)) ?? Object.keys(item.fields).find(name => text(item.fields[name]?.shape)) : undefined;
}

export function ControlRows({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows(), node = valueAt(document, path) as RepeatNode;
  if (node?.type !== 'repeat' || !node.props.layout) return null;
  const props = node.props, fields = document.localState ?? [];
  const options = fields.map(field => ({ value: field.id, label: field.id }));
  const set = (next: RepeatNode['props']) => onChange(replaceAt(document, [...path, 'props'], clean(next) as never), 'repeat-controls');
  const state = (id: string) => { let next = id, index = 2; while (fields.some(field => field.id === next)) next = `${id}-${index++}`; return next; };
  const createSearch = () => {
    const id = state('search'), flow = flowById(document, props.providerId), shape = flow?.inputs.schema;
    const field = searchField(shape);
    const search = { ...props.search!, stateId: id };
    const where = searchWhere(props, field, id);
    const next = { ...props, search, ...(where ? { where } : {}), noMatchText: props.noMatchText ?? 'No matches' };
    onChange(replaceAt({ ...document, localState: [...fields, { id, type: 'string', initial: '', maxLength: 64 }] }, [...path, 'props'], clean(next) as never), 'repeat-search');
  };
  return <><Switch label="Search" checked={Boolean(props.search)} onChange={on => set({ ...props, search: on ? { stateId: fields.find(field => field.type === 'string')?.id ?? 'search', placeholder: 'Search' } : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.search && <><SelectField label="Search field" value={props.search.stateId} options={options} onChange={stateId => set({ ...props, search: { ...props.search!, stateId } })}/><TextInput label="Search placeholder" value={props.search.placeholder} onCommit={placeholder => set({ ...props, search: { ...props.search!, placeholder } })}/><button type="button" onClick={createSearch}>Create a search field</button></>}
    <Switch label="Filters" checked={Boolean(props.filters)} onChange={on => set({ ...props, filters: on ? [{ stateId: fields.find(field => field.type === 'boolean' || field.type === 'choice')?.id ?? 'filter', label: 'Filter' }] : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.filters?.map((filter, index) => <SelectField key={index} label="Filter field" value={filter.stateId} options={options} onChange={stateId => set({ ...props, filters: props.filters!.map((entry, at) => at === index ? { ...entry, stateId } : entry) })}/>)}
    <Switch label="Sort" checked={Boolean(props.sort)} onChange={on => set({ ...props, sort: on ? { stateId: fields.find(field => field.type === 'choice')?.id ?? 'sort', label: 'Sort' } : undefined, noMatchText: on ? props.noMatchText ?? 'No matches' : props.noMatchText })}/>
    {props.sort && <><SelectField label="Sort field" value={props.sort.stateId} options={options} onChange={stateId => set({ ...props, sort: { ...props.sort!, stateId } })}/><Switch label="Reverse sort" checked={Boolean(props.sort.reverse)} onChange={on => set({ ...props, sort: { ...props.sort!, reverse: on ? { stateId: fields.find(field => field.type === 'boolean')?.id ?? 'reverse', label: 'Reverse' } : undefined } })}/></>}
    {(props.search || props.filters || props.sort) && <><TextInput label="No matches text" value={props.noMatchText ?? ''} onCommit={noMatchText => set({ ...props, noMatchText })}/><TextInput label="Reset text" value={props.resetLabel ?? 'Reset'} onCommit={resetLabel => set({ ...props, resetLabel })}/></>}
  </>;
}
