import type { Json } from '../types';
import type { Operand, Predicate, FormFlowOperand, FormFlowPredicate } from './expression';
import { scalarText } from './pipeline/text';
import { sameScalar, watching, type Environment, type ReadResult, unavailable, loading, value, valueAt } from './evaluator';
import { addDays, formatPattern, localDate, parseTime, weekday, zonedText } from './zoned-time';

const trim = /^[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g;
const scalar = (value: Json | undefined): value is string | number | boolean => typeof value === 'string' || typeof value === 'number' && Number.isFinite(value) || typeof value === 'boolean';
const string = (found: ReadResult): string | undefined => found.status === 'value' && typeof found.value === 'string' ? found.value.normalize('NFC') : undefined;
const integer = (found: ReadResult): number | undefined => found.status === 'value' && typeof found.value === 'number' && Number.isInteger(found.value) ? found.value : undefined;
const text = (found: string | undefined): ReadResult => found === undefined || [...found].length > 10000 ? unavailable : value(found);
const list = (found: Json[] | undefined, env: Environment): ReadResult => found === undefined || found.length > (env.flow ? 1000 : 256) ? unavailable : value(found);
const path = (found: Json, path?: string[]) => path ? valueAt(found,path) : found;
const visitsKey = Symbol('collection visits');
type WithVisits = Environment & { [visitsKey]?: { count: number } };
const missing = (result: ReadResult): ReadResult => result.status === 'loading' ? loading : unavailable;
export function operation(operand: Extract<Operand | FormFlowOperand, { type: 'text' | 'collection' | 'calendar' }>, env: Environment, evaluate: (operand: Operand | FormFlowOperand, env: Environment) => ReadResult, predicate: (where: Predicate | FormFlowPredicate, env: Environment) => 'yes' | 'no' | 'unknown'): ReadResult {
  const get = (operand?: Operand | FormFlowOperand): ReadResult => operand ? evaluate(operand, env) : unavailable;
  if (operand.type === 'text') {
    const found = get(operand.of), of = string(found);
    if (found.status !== 'value') return found;
    if (of === undefined) return unavailable;
    switch (operand.op) {
      case 'trim': return text(of.replace(trim, ''));
      case 'lower': return text(of.replace(/[A-Z]/g, c => c.toLowerCase()));
      case 'upper': return text(of.replace(/[a-z]/g, c => c.toUpperCase()));
      case 'length': return value([...of].length);
      case 'contains': case 'starts-with': case 'replace': {
        const search = get(operand.search), needle = string(search);
        if (needle === undefined) return missing(search);
        if (operand.op === 'contains') return value(of.includes(needle));
        if (operand.op === 'starts-with') return value(of.startsWith(needle));
        const with_ = get(operand.with), replacement = string(with_);
        return replacement === undefined ? missing(with_) : text(needle ? of.split(needle).join(replacement) : of);
      }
      case 'split': { const found = get(operand.separator), separator = string(found); return separator === undefined ? missing(found) : !separator ? unavailable : list(of ? of.split(separator) : [], env); }
      case 'slice': {
        const from = get(operand.start), to = operand.end ? get(operand.end) : undefined, start = integer(from), end = to ? integer(to) : undefined;
        if (start === undefined) return missing(from);
        if (to && end === undefined) return missing(to);
        const chars = [...of], index = (n: number) => Math.min(chars.length, Math.max(0, n < 0 ? chars.length + n : n));
        const a = index(start), b = end === undefined ? chars.length : index(end);
        return text(a >= b ? '' : chars.slice(a,b).join(''));
      }
    }
  }
  if (operand.type === 'calendar') {
    if (!env.clock) return unavailable;
    const raw = get(operand.of), found = string(raw);
    if (found === undefined) return missing(raw);
    const date = localDate(found, env.clock);
    if (!date) return unavailable;
    switch (operand.op) {
      case 'start-of-day': return text(zonedText({ days: date.wall.days, seconds: 0 }, env.clock.timeZone));
      case 'add-days': { const raw = get(operand.days), days = integer(raw); return days === undefined ? missing(raw) : text(addDays(found, days, env.clock)); }
      case 'parse-time': { const raw = operand.on ? get(operand.on) : undefined, on = raw ? string(raw) : undefined; return raw && !on ? missing(raw) : text(parseTime(found, on, env.clock)); }
      case 'format-pattern': return text(operand.pattern ? formatPattern(operand.pattern, found, env.clock) : undefined);
      case 'weekday': return value(weekday(date.wall.days));
    }
  }
  if (operand.op === 'concat') {
    const parts = (operand.lists ?? []).map(get);
    if (parts.some(part => part.status === 'loading')) return loading;
    if (parts.some(part => part.status !== 'value' || !Array.isArray(part.value))) return unavailable;
    const all = parts.flatMap(part => part.status === 'value' && Array.isArray(part.value) ? part.value : []);
    return list(all, env);
  }
  const found = get(operand.of);
  if (found.status !== 'value') return found;
  if (!Array.isArray(found.value) || found.value.length > (env.flow ? 1000 : 256)) return unavailable;
  const items = found.value;
  if (operand.op === 'join') {
    const found = get(operand.separator), separator = string(found);
    if (separator === undefined) return missing(found);
    const parts: string[] = [];
    for (const item of items) { if (item === null) continue; const part = scalarText(item); if (part === undefined) return unavailable; parts.push(part); }
    return text(parts.join(separator));
  }
  if (operand.op === 'toggle-member') {
    const member = get(operand.value);
    if (member.status !== 'value' || !scalar(member.value)) return member.status === 'loading' ? loading : unavailable;
    const exists = items.some(item => scalar(item) && sameScalar(item, member.value));
    return list(exists ? items.filter(item => !scalar(item) || !sameScalar(item,member.value)) : [...items,member.value], env);
  }
  if (operand.op === 'at') {
    const found = get(operand.index), index = integer(found); if (index === undefined) return missing(found);
    const at = index < 0 ? items.length + index : index;
    return at < 0 || at >= items.length ? unavailable : value(path(items[at], operand.path));
  }
  const output: Json[] = [];
  const visits = (env as WithVisits)[visitsKey] ?? { count: 0 };
  const base = Object.assign({}, env, { [visitsKey]: visits });
  let waiting = false;
  const scoped = (item: Json, index: number): Environment => ({ ...base, item, index });
  for (const [index,item] of items.entries()) {
    if (++visits.count > (env.flow ? 100000 : 1024)) return unavailable;
    if (operand.op === 'map' || operand.op === 'flat-map') {
      const next = operand.select ? evaluate(operand.select, scoped(item,index)) : unavailable;
      if (next.status === 'loading') return loading;
      if (next.status !== 'value') { if (!env.flow) return unavailable; output.push(null); }
      else if (operand.op === 'flat-map') { if (Array.isArray(next.value)) output.push(...next.value); }
      else output.push(next.value);
    } else {
      let loadingNow = false;
      const answer = operand.where ? predicate(operand.where, watching(scoped(item,index), () => { loadingNow = true; })) : 'no';
      if (answer === 'yes' && operand.op === 'some') return value(true);
      if (answer === 'no' && operand.op === 'every') return value(false);
      if (answer === 'yes' && operand.op === 'find') return value(path(item, operand.path));
      if (answer === 'yes' && operand.op === 'filter') output.push(item);
      if (answer === 'unknown') { if (env.flow) { if (operand.op === 'every') return value(false); } else if (loadingNow) waiting = true; else if (operand.op === 'every') return value(false); }
    }
  }
  if (operand.op === 'map' || operand.op === 'flat-map' || operand.op === 'filter') return waiting && operand.op === 'filter' ? loading : list(output,env);
  if (operand.op === 'find') return waiting ? loading : unavailable;
  if (operand.op === 'some') return waiting ? loading : value(false);
  return waiting ? loading : value(true);
}
