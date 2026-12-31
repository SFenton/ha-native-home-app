import type { DateStyle, DurationStyle, DurationUnit, FormatSpec, Operand, Predicate, TextCase } from '../../shared/composition/expression';
import type { FormFlowOperand } from '../../shared/composition/expression';
import type { FormFlow } from '../../shared/composition/form-flow';
import type { Json } from '../../shared/types';
import type { ValueKind } from './condition';
import { rebuiltFrom } from '../editors/provenance';

/**
 * The token line's pure logic (spec "The token line"): between a text slot and the parts the line shows (typed text and value tokens).
 * No token is a `literal`; one bare text token is a `read`; anything else is a `format` whose arguments are named `a`, `b`, … and never shown.
 */

/** Whether an operand is a use of a logic template, a setting of the template being edited, or a text or number a setting stands in: each is one token. */
export const isLogicOperand = (operand: unknown): boolean => {
  if (!operand || typeof operand !== 'object') return false;
  const value = operand as { type?: string; value?: { type?: string } };
  return value.type === 'logic-ref' || value.type === 'hole' || (value.type === 'literal' && value.value?.type === 'hole');
};

/** A value inside text: the operand it reads, and the decimals when it is a number. */
export interface Token {
  operand: Operand; digits?: number;
  /** The name the text gives the value, when an author chose one: it is kept on writing and names a value that has no words of its own (a rule). */ name?: string;
  /** Set (to the same count as `digits`, or fewer) when the number keeps its trailing zeros: 72 reads 72.0 (`minimumFractionDigits`). */
  minDigits?: number;
  /** Set when the number drops its extra decimals instead of rounding (`sh.math-truncate@1`): written as `truncate(value, digits)`. Needs `digits`. */ truncate?: boolean;
  /** Set when the value is drawn as a date. */ dateStyle?: DateStyle;
  /** Set when the number is drawn as a duration (`sh.duration-format@1`); `unit` is for the compact style. */ duration?: { style: DurationStyle; unit?: DurationUnit };
  /** Set when the text is drawn with capitals: `title` after each underscore (`heat_cool` reads Heat Cool), `words` after each underscore and space (`wheel stuck` reads Wheel Stuck). */ textCase?: TextCase;
}
/**
 * The token a picked value starts as. A time of last change, or the clock to the second, is a moment: it starts drawn as a time ("Since 9:30 PM"), not as the raw
 * time stamp; the Date Style choice changes it.
 */
export const newToken = (operand: Operand): Token => operand.type === 'last-changed' || (operand.type === 'clock' && operand.part === 'now-second') ? { operand, dateStyle: 'time' } : { operand };
/** A piece of the line: typed text, or a value. */
export type Part = { text: string } | { token: Token };

/** The most values one line holds. */
export const MAX_TOKENS = 16;
/** Text can't contain `{` or `}`: they stand for values in the stored pattern. */
export const stripBraces = (text: string) => text.replace(/[{}]/g, '');
/** Whether typed text holds a brace that was refused. */
export const hasBraces = (text: string) => /[{}]/.test(text);
/** The count of values in a line. */
export const tokenCount = (parts: readonly Part[]) => parts.filter(part => 'token' in part).length;
/** Whether the 17th value would be refused. */
export const tooMany = (parts: readonly Part[]) => tokenCount(parts) > MAX_TOKENS;

const argName = (index: number) => index < 26 ? String.fromCharCode(97 + index) : `v${index}`;
const isArgName = (name: string) => /^([a-z]|v\d+)$/.test(name);

/** Merges neighbouring text and drops empty text, so a line has one canonical form. */
export function tidy(parts: readonly Part[]): Part[] {
  const out: Part[] = [];
  for (const part of parts) {
    if ('text' in part) {
      if (!part.text) continue;
      const last = out.at(-1);
      if (last && 'text' in last) out[out.length - 1] = { text: last.text + part.text }; else out.push({ text: part.text });
    } else out.push(part);
  }
  return out;
}

/** Writes the parts as an operand: a `literal`, one bare text `read`, or a `format`. */
export function writeLine(parts: readonly Part[]): Operand {
  const line = tidy(parts);
  const tokens = line.filter((part): part is { token: Token } => 'token' in part);
  if (!tokens.length) return { type: 'literal', value: line.map(part => 'text' in part ? part.text : '').join('') };
  if (line.length === 1 && isLogicOperand(tokens[0].token.operand) && tokens[0].token.digits === undefined && tokens[0].token.dateStyle === undefined && !tokens[0].token.textCase && !tokens[0].token.duration) return tokens[0].token.operand;
  if (line.length === 1 && tokens[0].token.operand.type === 'read' && tokens[0].token.operand.as === 'string' && tokens[0].token.digits === undefined && tokens[0].token.dateStyle === undefined && !tokens[0].token.textCase && !tokens[0].token.duration) return tokens[0].token.operand;
  const args: Record<string, Operand> = {}, formats: Record<string, FormatSpec> = {};
  let pattern = '', index = 0;
  for (const part of line) {
    if ('text' in part) { pattern += part.text; continue; }
    const auto = argName(index++), name = part.token.name && !Object.hasOwn(args, part.token.name) ? part.token.name : auto;
    args[name] = part.token.truncate && part.token.digits !== undefined && !part.token.duration ? { type: 'math', op: 'truncate', args: [part.token.operand, { type: 'literal', value: part.token.digits }] } : part.token.operand; pattern += `{${name}}`;
    if (part.token.dateStyle !== undefined) formats[name] = { date: { style: part.token.dateStyle } };
    else if (part.token.textCase) formats[name] = { text: { case: part.token.textCase } };
    else if (part.token.duration) formats[name] = { duration: part.token.duration };
    else if (part.token.digits !== undefined) formats[name] = { number: { maximumFractionDigits: part.token.digits, ...(part.token.minDigits !== undefined ? { minimumFractionDigits: part.token.minDigits } : {}) } };
  }
  return { type: 'format', pattern, args, ...(Object.keys(formats).length ? { formats } : {}) };
}

/** Reads an operand as parts, or undefined when the line cannot show it (a rule, a map, math: a custom value). */
export function parseLine(operand: Operand): Part[] | undefined {
  if (isLogicOperand(operand)) return [{ token: { operand } }];
  if (operand.type === 'literal') return typeof operand.value === 'string' ? tidy([{ text: operand.value }]) : undefined;
  if (operand.type === 'read') return [{ token: { operand } }];
  if (operand.type !== 'format') return undefined;
  const parts: Part[] = [];
  let rest = operand.pattern;
  for (let open = rest.indexOf('{'); open >= 0; open = rest.indexOf('{')) {
    const close = rest.indexOf('}', open);
    if (close < 0) return undefined;
    parts.push({ text: rest.slice(0, open) });
    const name = rest.slice(open + 1, close), arg = operand.args[name];
    if (!arg) return undefined;
    // `truncate(value, n)` under a number format of the same n is a token that cuts off.
    const spec = operand.formats?.[name], cut = arg.type === 'math' && arg.op === 'truncate' && arg.args.length === 2 && arg.args[1].type === 'literal' && spec && 'number' in spec && spec.number.maximumFractionDigits === arg.args[1].value;
    const digits = spec && 'number' in spec ? spec.number.maximumFractionDigits : undefined, dateStyle = spec && 'date' in spec ? spec.date.style : undefined;
    const minDigits = spec && 'number' in spec ? spec.number.minimumFractionDigits : undefined;
    parts.push({ token: { operand: cut ? (arg as Extract<Operand, { type: 'math' }>).args[0] : arg, ...(isArgName(name) ? {} : { name }), ...(cut ? { truncate: true } : {}), ...(digits !== undefined ? { digits } : {}), ...(minDigits !== undefined ? { minDigits } : {}), ...(dateStyle !== undefined ? { dateStyle } : {}), ...(spec && 'text' in spec ? { textCase: spec.text.case } : {}), ...(spec && 'duration' in spec ? { duration: spec.duration } : {}) } });
    rest = rest.slice(close + 1);
  }
  parts.push({ text: rest });
  return tidy(parts);
}

/** A text slot's content as an operand: the slot's `literal` and `read` are operands already, an `expr` holds one. */
export function slotOperand(slot: { type: string } & Record<string, unknown>): Operand | undefined {
  if (slot.type === 'literal') return { type: 'literal', value: slot.value as string };
  if (slot.type === 'read') {
    const { fallback: _fallback, whenUnavailable: _whenUnavailable, ...operand } = slot;
    return operand as unknown as Operand;
  }
  if (slot.type === 'expr') return slot.value as Operand;
  if (['format', 'map', 'math', 'object', 'list', 'date', 'choose', 'control', 'viewer', 'raw-state', 'last-changed', 'list-count', 'list-includes', 'count', 'item', 'param', 'clock', 'index', 'step'].includes(slot.type))
    return slot as unknown as Operand;
  return undefined;
}

export interface FormFlowToken {
  group: 'form' | 'results' | 'step';
  label: string;
  operand: FormFlowOperand;
  kind: ValueKind;
}
/** Token groups only supplied inside a form-flow editor. Result paths come from kept operation samples. */
export function formFlowTokenGroups(flow: FormFlow, samples: Readonly<Record<string, readonly Json[]>>): FormFlowToken[] {
  const out: FormFlowToken[] = [];
  for (const item of flow.draft) {
    const as = item.kind === 'number' ? 'number' : item.kind === 'boolean' ? 'boolean' : 'string';
    out.push({
      group: 'form', label: item.key, operand: { type: 'read', from: { type: 'draft', key: item.key }, as, missing: 'unavailable' },
      kind: as === 'number' ? 'number' : as === 'boolean' ? 'yesno' : 'text',
    });
  }
  const walk = (operation: string, value: Json, path: string[], depth: number) => {
    if (depth > 4 || out.length > 200) return;
    if (Array.isArray(value)) return value.slice(0, 1).forEach(item => walk(operation, item, path, depth + 1));
    if (value !== null && typeof value === 'object')
      return Object.entries(value).forEach(([name, child]) => walk(operation, child, [...path, name], depth + 1));
    const as = typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
    out.push({
      group: 'results', label: `${operation} · ${path.join(' > ')}`,
      operand: { type: 'read', from: { type: 'result', operation, path }, as, missing: 'unavailable' },
      kind: as === 'number' ? 'number' : as === 'boolean' ? 'yesno' : 'text',
    });
  };
  for (const operation of flow.operations ?? []) {
    const sample = samples[operation.id]?.find(value => value !== null);
    if (sample !== undefined) walk(operation.id, sample, [], 0);
  }
  out.push(
    { group: 'step', label: 'Step Number', operand: { type: 'step', part: 'number' }, kind: 'number' },
    { group: 'step', label: 'Step Count', operand: { type: 'step', part: 'count' }, kind: 'number' },
    { group: 'step', label: 'Step Id', operand: { type: 'step', part: 'id' }, kind: 'text' },
  );
  return out;
}
/** Keeps text-slot settings at the root, wrapping even a literal when those settings must survive an edit. */
export function operandSlot(operand: Operand, previous?: unknown): { type: string } & Record<string, unknown> {
  const settings = previous && typeof previous === 'object' && 'type' in previous && (previous.type === 'read' || previous.type === 'expr')
    ? { ...('fallback' in previous ? { fallback: previous.fallback } : {}), ...('whenUnavailable' in previous ? { whenUnavailable: previous.whenUnavailable } : {}) }
    : {};
  if (operand.type === 'literal' && typeof operand.value === 'string' && !Object.keys(settings).length) return { type: 'literal', value: operand.value };
  const slot = operand.type === 'read' ? operand : { type: 'expr', value: operand };
  return rebuiltFrom(previous, { ...slot, ...settings });
}

/** The rules "Wording for 0 and 1…" turns a line into: 0 reads "None", 1 reads the line with the number written out, otherwise the line as it was. */
export function wordingFor01(parts: readonly Part[], at: number): { cases: { when: Predicate; then: Operand }[]; otherwise: Operand } | undefined {
  const target = parts[at];
  if (!target || !('token' in target)) return undefined;
  const subject: Operand = target.token.operand.type === 'read' ? { ...target.token.operand, as: 'number' } : target.token.operand;
  const eq = (value: number): Predicate => ({ type: 'compare', op: 'eq', left: subject, right: { type: 'literal', value } });
  const one = parts.map((part, index) => index === at ? { text: '1' } : part);
  return {
    cases: [{ when: eq(0), then: { type: 'literal', value: 'None' } }, { when: eq(1), then: writeLine(one) }],
    otherwise: writeLine(parts),
  };
}
