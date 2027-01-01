import { describe, expect, it } from 'vitest';
import { evaluateOperand, evaluatePredicate, type Environment } from '../src/shared/composition/evaluator';
import type { Operand, Predicate } from '../src/shared/composition/expression';
import { checkOperand } from '../src/shared/composition/expression';
import { addDays, clockInZone, formatPattern, localDate, parseTime } from '../src/shared/composition/zoned-time';
import { secondsBetween } from '../src/shared/composition/pipeline/dates';

const lit = (value: string | number | boolean | null): Operand => ({ type: 'literal', value });
const env: Environment = { read: () => ({ status: 'unavailable' }), clock: { now: '2026-11-02T09:30:00', utcOffsetMinutes: -480, timeZone: 'America/Los_Angeles' } };
const run = (operand: Operand, extra: Partial<Environment> = {}) => evaluateOperand(operand, { ...env, ...extra });
const eq = (left: Operand, right: Operand): Predicate => ({ type: 'compare', op: 'eq', left, right });

describe('W04 operand operations', () => {
  it('normalizes text, counts scalars and only trims the pinned whitespace', () => {
    expect(run({ type: 'text', op: 'length', of: lit('e\u0301😀') })).toEqual({ status: 'value', value: 2 });
    expect(run({ type: 'text', op: 'trim', of: lit('\u0085a\ufeff') })).toEqual({ status: 'value', value: 'a' });
    expect(run({ type: 'text', op: 'upper', of: lit('éßa') })).toEqual({ status: 'value', value: 'éßA' });
    expect(run({ type: 'text', op: 'replace', of: lit('aaa'), search: lit('aa'), with: lit('b') })).toEqual({ status: 'value', value: 'ba' });
    expect(run({ type: 'text', op: 'split', of: lit('a,,b'), separator: lit(',') })).toEqual({ status: 'value', value: ['a','','b'] });
    expect(run({ type: 'text', op: 'slice', of: lit('😀abc'), start: lit(-2) })).toEqual({ status: 'value', value: 'bc' });
  });
  it('scopes lambdas, short circuits, and caps page collections', () => {
    const where = eq({ type: 'index' }, lit(1));
    expect(run({ type: 'collection', op: 'find', of: { type: 'literal', value: ['a','b'] }, where })).toEqual({ status: 'value', value: 'b' });
    expect(run({ type: 'collection', op: 'some', of: { type: 'literal', value: [1,2] }, where: eq({ type: 'item', path: [] }, lit(1)) })).toEqual({ status: 'value', value: true });
    expect(run({ type: 'collection', op: 'at', of: { type: 'literal', value: ['a','b'] }, index: lit(-1) })).toEqual({ status: 'value', value: 'b' });
    expect(run({ type: 'collection', op: 'toggle-member', of: { type: 'literal', value: [1,2,1] }, value: lit(1) })).toEqual({ status: 'value', value: [2] });
    expect(run({ type: 'collection', op: 'map', of: { type: 'literal', value: Array(257).fill(1) }, select: { type: 'item', path: [] } })).toEqual({ status: 'unavailable' });
    expect(evaluatePredicate(eq(lit(1), lit(1)), env)).toBe('yes');
  });
  it('checks new operands and their patterns', () => {
    expect(checkOperand({ type: 'text', op: 'split', of: lit('a'), separator: lit('') }, '', false, false).issues[0]).toMatchObject({ code: 'invalid_value' });
    expect(checkOperand({ type: 'calendar', op: 'format-pattern', of: lit('2026-11-02'), pattern: 'YYYY-MM-DD' }, '', false, false).issues).toEqual([]);
    expect(checkOperand({ type: 'calendar', op: 'format-pattern', of: lit('2026-11-02'), pattern: 'Q' }, '', false, false).issues[0]).toMatchObject({ code: 'invalid_value' });
  });
});

describe('W04 calendar and DST', () => {
  it('uses the offset at the instant rather than the current clock offset', () => {
    expect(clockInZone({ now: '2026-11-02T09:30:00', utcOffsetMinutes: -480, timeZone: 'America/Los_Angeles' }, 'UTC')).toEqual({ now: '2026-11-02T17:30:00', utcOffsetMinutes: 0, timeZone: 'UTC' });
    expect(localDate('2026-07-15T07:30:00Z', env.clock!)?.wall.seconds).toBe(1800);
    expect(secondsBetween('2026-03-08', '2026-03-09', env.clock!)).toBe(82800);
    expect(secondsBetween('2026-11-01', '2026-11-02', env.clock!)).toBe(90000);
  });
  it('handles DST gaps, repeated times and civil date arithmetic', () => {
    expect(addDays('2026-03-07T02:30:00-08:00', 1, env.clock!)).toBe('2026-03-08T03:30:00-07:00');
    expect(addDays('2026-11-01T01:30:00-08:00', 0, env.clock!)).toBe('2026-11-01T01:30:00-08:00');
    expect(addDays('bad', 1, env.clock!)).toBeUndefined();
    expect(parseTime('9:05PM', '2026-11-02', env.clock!)).toBe('2026-11-02T21:05:00-08:00');
    expect(formatPattern("YYYY-MM-DD 'at' HH:mm", '2026-11-02T09:05:00', env.clock!)).toBe('2026-11-02 at 09:05');
    expect(formatPattern("dddd, MMMM D 'at' h:mm A 'M'", '2026-11-01T01:30:00-07:00', env.clock!)).toBe('Sunday, November 1 at 1:30 AM M');
  });
});
