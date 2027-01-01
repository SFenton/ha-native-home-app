import { flushSync } from 'react-dom';
import { useRef } from 'react';
import type { RepeatProps } from '../../../shared/composition/schema';
import { useRender } from '../../render-context';
import type { Json } from '../../../shared/types';

export function RepeatControlsBar({ props, refresh, refreshing }: { props: RepeatProps; refresh?(): void; refreshing?: boolean }) {
  const { field, local, run } = useRender(), input = useRef<HTMLInputElement>(null);
  const set = (id: string, value: Json) => { const definition = field(id); if (!definition || typeof value !== 'string' && typeof value !== 'boolean') return; run({ type: 'set-local', stateId: id, value: { type: typeof value, value } as import('../../../shared/composition/shell').LocalValue }); };
  const current = (id: string) => local(id)?.value;
  const reset = () => { for (const id of [props.search?.stateId, ...(props.filters ?? []).map(filter => filter.stateId), props.sort?.stateId, props.sort?.reverse?.stateId]) if (id) { const definition = field(id); if (definition) flushSync(() => set(id, definition.initial)); } };
  const controls = Boolean(props.search || props.filters || props.sort);
  const active = Boolean(props.search && typeof current(props.search.stateId) === 'string' && (current(props.search.stateId) as string).trim()
    || props.filters?.some(filter => current(filter.stateId) !== field(filter.stateId)?.initial)
    || props.sort && (current(props.sort.stateId) !== field(props.sort.stateId)?.initial || props.sort.reverse && current(props.sort.reverse.stateId) !== field(props.sort.reverse.stateId)?.initial));
  if (!controls && !props.pullToRefresh) return null;
  return <div className="sh-repeat-controls">
    {props.search && <div className="sh-repeat-search"><input ref={input} aria-label={props.search.placeholder} placeholder={props.search.placeholder} value={typeof current(props.search.stateId) === 'string' ? current(props.search.stateId) as string : ''} onChange={event => set(props.search!.stateId, event.target.value)}/>{Boolean(current(props.search.stateId)) && <button type="button" aria-label={props.search.clearLabel ?? 'Clear search'} onClick={() => { flushSync(() => set(props.search!.stateId, '')); input.current?.focus(); }}>×</button>}</div>}
    {props.filters?.map(filter => { const definition = field(filter.stateId); if (definition?.type === 'boolean') return <button type="button" key={filter.stateId} aria-pressed={current(filter.stateId) === true} onClick={() => set(filter.stateId, !current(filter.stateId))}>{filter.label}</button>; if (definition?.type !== 'choice') return null; return <label key={filter.stateId}>{filter.label}<select value={String(current(filter.stateId) ?? '')} onChange={event => set(filter.stateId, event.target.value)}>{definition.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>; })}
    {props.sort && <><label>{props.sort.label}<select value={String(current(props.sort.stateId) ?? '')} onChange={event => set(props.sort!.stateId, event.target.value)}>{field(props.sort.stateId)?.type === 'choice' && (field(props.sort.stateId) as Extract<import('../../../shared/composition/shell').LocalField, { type: 'choice' }>).options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>{props.sort.reverse && <button type="button" aria-pressed={current(props.sort.reverse.stateId) === true} onClick={() => set(props.sort!.reverse!.stateId, !current(props.sort!.reverse!.stateId))}>{props.sort.reverse.label}</button>}</>}
    {controls && active && <button type="button" data-reset="" onClick={reset}>{props.resetLabel ?? 'Reset'}</button>}
    {props.pullToRefresh && <button type="button" data-refresh="" aria-busy={refreshing || undefined} onClick={refresh}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>}
  </div>;
}
