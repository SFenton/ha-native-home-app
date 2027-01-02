import type { Json } from '../types';
import { evaluateOperand, evaluatePredicate, type Environment } from './evaluator';
import type { RepeatProps } from './schema';
import { rowKey } from './pipeline/paging';
import { compareKeys, sortKey } from './pipeline/evaluate';
import { valueAt } from './pipeline/operands';
import { scalarText } from './pipeline/text';

export interface CollectionRow { row: Json; key?: string; index: number; baseIndex: number }
export interface CollectionSection { key: string | number | boolean | null; title: string; index: number; count: number; rows: CollectionRow[] }
export interface CollectionEvaluation { rows: CollectionRow[]; sections: CollectionSection[]; matchedCount: number; truncated: boolean; active: boolean; noMatch: boolean }
export const collectionLimit = (props: RepeatProps, host: 'page' | 'inline' | 'strip' = 'inline'): number => props.limit ?? (host === 'page' && props.loadMore ? 200 : 100);
export function evaluateRepeatCollection(props: RepeatProps, records: readonly Json[], env: Environment, options: { host?: 'page' | 'inline' | 'strip'; stateValues?: Readonly<Record<string, Json>>; initial?: Readonly<Record<string, Json>>; phase?: 'loading' | 'ready' | 'empty' | 'stale' | 'unavailable' | 'error' } = {}): CollectionEvaluation {
  const local = options.stateValues ?? env.localState ?? {}, initial = options.initial ?? {};
  const clock = env.clock ?? { now: '2026-01-01T00:00:00', utcOffsetMinutes: 0, timeZone: 'UTC' };
  const value = (operand: import('./expression').Operand, row: Json, index: number, section?: Environment['section']): Json | undefined => {
    const found = evaluateOperand(operand, { ...env, item: row, index, section, localState: local });
    return found.status === 'value' ? found.value : undefined;
  };
  const key = (row: Json): string | undefined => props.key ? rowKey(valueAt(row, props.key)) : undefined;
  const positions = new Map<string, number>(), unique: { row: Json; key?: string; baseIndex: number }[] = [];
  records.forEach((row, baseIndex) => {
    const id = key(row), previous = id === undefined ? undefined : positions.get(id);
    if (previous !== undefined) unique[previous].row = row;
    else { if (id !== undefined) positions.set(id, unique.length); unique.push({ row, key: id, baseIndex }); }
  });
  const matched = unique.filter(entry => !props.where || evaluatePredicate(props.where, { ...env, item: entry.row, index: entry.baseIndex, localState: local }) === 'yes');
  const selected = props.sort ? local[props.sort.stateId] : undefined;
  const keys = props.sort?.orders?.find(order => order.option === selected)?.keys ?? props.order;
  const reverse = props.sort?.reverse ? local[props.sort.reverse.stateId] === true : false;
  if (keys?.length) {
    const context = { clock };
    const cached = matched.map(entry => ({ entry, keys: keys.map(key => sortKey(value(key.value, entry.row, entry.baseIndex) ?? null, key.kind, context)) }));
    cached.sort((a, b) => {
      for (let index = 0; index < keys.length; index++) {
        const key = keys[index], difference = compareKeys(a.keys[index], b.keys[index]);
        if (a.keys[index] === undefined || b.keys[index] === undefined) { if (difference) return difference; continue; }
        if (difference) return difference * ((key.direction === 'descending') !== reverse ? -1 : 1);
      }
      return a.entry.baseIndex - b.entry.baseIndex;
    });
    matched.splice(0, matched.length, ...cached.map(item => item.entry));
  }
  const limit = collectionLimit(props, options.host);
  const rows = matched.slice(0, limit).map((entry, index) => ({ ...entry, index }));
  const active = Boolean(props.search && typeof local[props.search.stateId] === 'string' && (local[props.search.stateId] as string).trim() || props.filters?.some(filter => local[filter.stateId] !== initial[filter.stateId]));
  const noMatch = rows.length === 0 && active && (options.phase === 'ready' || options.phase === 'stale');
  const buckets = new Map<string, { key: string | number | boolean | null; rows: CollectionRow[] }>();
  const bucket = (key: string | number | boolean | null) => rowKey(key) ?? 'null';
  const groups = props.sections;
  if (groups?.order.type === 'declared') for (const entry of groups.values ?? []) buckets.set(bucket(entry.key), { key: entry.key, rows: [] });
  for (const entry of rows) {
    const raw = groups ? value(groups.by, entry.row, entry.index) : null;
    const scalar = typeof raw === 'string' || typeof raw === 'number' && Number.isFinite(raw) || typeof raw === 'boolean' ? raw : null;
    const id = bucket(scalar);
    if (!buckets.has(id)) buckets.set(id, { key: scalar, rows: [] });
    buckets.get(id)!.rows.push(entry);
  }
  if (!groups) return { rows, sections: [], matchedCount: matched.length, truncated: matched.length > limit, active, noMatch };
  if (groups.showEmpty) for (const entry of groups.values ?? []) if (!buckets.has(bucket(entry.key))) buckets.set(bucket(entry.key), { key: entry.key, rows: [] });
  let ordered = [...buckets.values()].filter(group => group.rows.length || groups.showEmpty);
  if (groups.order.type === 'key') {
    const order = groups.order, context = { clock };
    ordered.sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === b.key ? 0 : a.key === null ? 1 : -1;
      return compareKeys(sortKey(a.key, order.kind, context), sortKey(b.key, order.kind, context)) * (order.direction === 'descending' ? -1 : 1);
    });
  } else if (groups.order.type === 'first-seen') ordered = [...buckets.values()].filter(group => group.rows.length || groups.showEmpty);
  let index = 0;
  const sections = ordered.map((group, at) => {
    const scope = { key: group.key, count: group.rows.length, index: at };
    const title = (groups.label ? value(groups.label, null, at, scope) : undefined) ?? groups.values?.find(item => bucket(item.key) === bucket(group.key))?.title ?? scalarText(group.key ?? null) ?? groups.noneText ?? 'Other';
    const rows = group.rows.map(entry => ({ ...entry, index: index++ }));
    return { ...scope, title: typeof title === 'string' ? title : groups.noneText ?? 'Other', rows };
  });
  return { rows: sections.flatMap(section => section.rows), sections, matchedCount: matched.length, truncated: matched.length > limit, active, noMatch };
}
