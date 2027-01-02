import { z } from 'zod/v4';
import { shapeAt, type Shape } from './pipeline/shape';
import { identifierSchema } from '../validation';
import type { Json } from '../types';
import type { CompositionIssue } from './json';
import { attachSchemaAccounting, beginSchemaAccounting, reportAccounting } from './studio-logic/accounting';
import { localValueSchema } from './shell';
import { tokensFor } from './zoned-time';

/**
 * The generic grammar the native app accepts (`ServerUIOperand`, `ServerUIPredicate`, `ServerUICallService`,
 * `ServerUIExpressionParser`): a closed operand and predicate language, authored `call-service` actions and per-node
 * `visibleWhen` rules. There is no template language. `checkOperand`, `checkPredicate` and `checkCallService` port the
 * app parser's limits and combination rules with the same pointers; the Zod schemas carry the structure.
 */
const object = z.strictObject;
const id = identifierSchema;
export const formFlowDraftKeySchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/, 'Use 1-40 letters, numbers or underscores, starting with a letter');
const text = (maximum: number, blank = false) => z.string().max(maximum).refine(value => blank || Boolean(value.trim()));

export const MAX_EXPRESSION_DEPTH = 8;
export const MAX_EXPRESSION_NODES = 64;
export const MAX_CALL_NODES = 128;
export const callTargetKeys = ['entity_id', 'device_id', 'area_id', 'floor_id', 'label_id'] as const;
/** The math operations; `truncate` (toward zero, 1 or 2 arguments) is `sh.math-truncate@1`. */
export const mathOperations = ['add', 'subtract', 'multiply', 'divide', 'min', 'max', 'round', 'clamp', 'scale', 'truncate'] as const;
export const compareOperations = ['eq', 'ne', 'above', 'below', 'before', 'after'] as const;
export const parameterName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/);
export const MAX_CONDITION_NODES = 32;
export const MAX_CONDITION_DEPTH = 6;
export const MAX_RULE_CASES = 16;
/** The most entries a `count` operand tests (`sh.count@1`). One test each, so a full count is 33 nodes of the 64 an expression may hold. */
export const MAX_COUNT_ENTRIES = 32;
/** A `person.*` entity id, the form a `count` entry's viewer filter lists (`sh.count@1`). */
export const PERSON_ENTITY_ID = /^person\.[a-z0-9_]+$/;
export const whenUnknownPolicies = ['show', 'hide', 'keep'] as const;
/** What `enabledWhen` does while its condition cannot be answered (`sh.enabled-when@1`): enabled, disabled, or keep what it was. */
export const enabledUnknownPolicies = ['enabled', 'disabled', 'keep'] as const;
/** The date styles a `format` operand offers (six under `sh.pipeline-operands@1`, `hour` and `weekday` under `sh.flow-extras@1`), drawn in the phone's language and region. */
export const dateStyles = ['short-date', 'long-date', 'weekday-date', 'time', 'date-time', 'relative', 'hour', 'weekday'] as const;
/** The two date styles that need `sh.flow-extras@1`: the hour (`7 PM`) and the short weekday (`Mon`). */
export const flowExtrasDateStyles: readonly DateStyle[] = ['hour', 'weekday'];
/** The ways a `date` operand measures two moments: whole days between them, or how far the clock is from the first to the second (`sh.flow-extras@1`). */
export const dateOperations = ['days-between', 'progress', 'seconds-between'] as const;
export const textOperations = ['trim', 'lower', 'upper', 'length', 'contains', 'starts-with', 'replace', 'split', 'slice'] as const;
export const collectionOperations = ['map', 'flat-map', 'filter', 'some', 'every', 'find', 'at', 'join', 'concat', 'toggle-member'] as const;
export const calendarOperations = ['start-of-day', 'add-days', 'parse-time', 'format-pattern', 'weekday'] as const;
export type ReadKind = 'string' | 'number' | 'boolean' | 'entity-id' | 'list';
export type ViewerField = 'userId' | 'isAdmin' | 'personEntityId' | 'name';
interface TextOperation<T> { type: 'text'; op: typeof textOperations[number]; of: T; search?: T; with?: T; separator?: T; start?: T; end?: T }
interface CollectionOperation<T,P> { type: 'collection'; op: typeof collectionOperations[number]; of?: T; select?: T; where?: P; path?: string[]; index?: T; separator?: T; lists?: T[]; value?: T }
interface CalendarOperation<T> { type: 'calendar'; op: typeof calendarOperations[number]; of: T; days?: T; on?: T; pattern?: string }
/** What a `clock` operand reads: today's date, the wall time now (to the minute's tick), or the wall time now to the second (`sh.countdown@1`, a 1 Hz tick). */
export const clockParts = ['today', 'now', 'now-second'] as const;
/**
 * The styles of a duration `format` spec (`sh.duration-format@1`). The argument is a number of seconds (`unit` `minutes` on `compact` says minutes):
 * `compact` `30m`, `1h 30m`; `clock` `05:00`, `01:00:00`; `minutes-seconds` `4:30`; `span` `1 hour`, `3 days`, `3 weeks`, `2 months`.
 */
export const durationStyles = ['compact', 'clock', 'minutes-seconds', 'span'] as const;
/** The unit of a `compact` duration's number. */
export const durationUnits = ['seconds', 'minutes'] as const;
export type DurationStyle = typeof durationStyles[number];
export type DurationUnit = typeof durationUnits[number];
export type DateStyle = typeof dateStyles[number];
/**
 * The cases a text format asks for: `title` capitalizes after each underscore (`sh.pipeline-operands@1`), `words` after each underscore and each space
 * (`sh.text-case-words@1`, its own id so the robot's "Wheel Stuck" need not wait for the pipeline).
 */
export const textCases = ['title', 'words'] as const;
export type TextCase = typeof textCases[number];
/**
 * How one argument of a `format` operand is drawn: a number with at most six fraction digits (and, from `sh.pipeline-operands@1`, at least
 * `minimumFractionDigits` of them, so `72.0` keeps its zero), a date in one of the closed styles, or text with a capital on each word (`title`: `sh.pipeline-operands@1`; `words`: `sh.text-case-words@1`).
 */
export type FormatSpec = { number: { maximumFractionDigits: number; minimumFractionDigits?: number } } | { date: { style: DateStyle } } | { text: { case: TextCase } }
  | { duration: { style: DurationStyle; unit?: DurationUnit } };
/** The number of arguments each math operation takes. */
export const mathArity: Record<typeof mathOperations[number], [number, number]> = {
  add: [2, 8], multiply: [2, 8], min: [2, 8], max: [2, 8], subtract: [2, 2], divide: [2, 2], round: [1, 2], clamp: [3, 3], scale: [5, 5], truncate: [1, 2],
};

// MARK: Types

/**
 * One entry of a `count` operand (`sh.count@1`): a condition over one or more entities' state or attributes, counted once when it holds, and an optional
 * viewer filter. With `viewer`, the entry is considered only while the signed-in person is one of the listed `person.*` entities, so one list can give
 * each person a different count.
 */
export type CountEntry<TPredicate = Predicate> = { test: TPredicate; viewer?: { personEntityIds: string[] } };

type OperandLeaf =
  | { type: 'literal'; value: Json }
  | { type: 'read'; from: { type: 'source'; sourceId: string; path: string[]; key?: { type: 'literal'; value: string } | { type: 'item'; path: string[] } } | { type: 'local-state'; stateId: string }; as: ReadKind; missing: 'unavailable' }
  | { type: 'present-arg'; name: string; path?: string[] }
  /** The value a control is sending. Inside a dial control's one call, `stopper` names which stopper's value (`sh.dial-control@1`). */
  | { type: 'control'; stopper?: string }
  | { type: 'viewer'; field: ViewerField }
  // Reads of an entity that the plain `read` cannot give. Never inside a flow.
  /** The state text of an `ha-entity` source exactly as Home Assistant reports it, `unknown` and `unavailable` included (`sh.raw-state@1`). */
  | { type: 'raw-state'; sourceId: string }
  /** When the state of an `ha-entity` source last changed, as `YYYY-MM-DDTHH:MM:SS.sssZ` (`sh.entity-time@1`): text, or unavailable while the entity is. */
  | { type: 'last-changed'; sourceId: string }
  /** How many items the list attribute of an `ha-entity` source holds (`sh.list-read@1`): a number. */
  | { type: 'list-count'; from: { type: 'source'; sourceId: string; path: string[] } }
  // Flow variants, gated by `sh.pipeline-operands@1`; `item` and `param` stand only inside a flow (the compiler's rule).
  | { type: 'item'; path: string[] }
  | { type: 'param'; name: string }
  | { type: 'clock'; part: typeof clockParts[number] }
  /** The 0-based position of the item a step or a repeat is looking at (`sh.repeat@1`). */
  | { type: 'index' }
  | { type: 'section'; field: 'key' | 'count' | 'index' };
export type Operand = OperandLeaf
  | { type:'text'; op:typeof textOperations[number]; of:Operand; search?:Operand; with?:Operand; separator?:Operand; start?:Operand; end?:Operand }
  | { type:'collection'; op:typeof collectionOperations[number]; of?:Operand; select?:Operand; where?:Predicate; path?:string[]; index?:Operand; separator?:Operand; lists?:Operand[]; value?:Operand }
  | { type:'calendar'; op:typeof calendarOperations[number]; of:Operand; days?:Operand; on?:Operand; pattern?:string }
  | { type: 'format'; pattern: string; args: Record<string, Operand>; formats?: Record<string, FormatSpec> }
  /** Whether the list attribute of an `ha-entity` source holds an item equal to `value` (`sh.list-read@1`): yes or no. */
  | { type: 'list-includes'; from: { type: 'source'; sourceId: string; path: string[] }; value: Operand }
  /**
   * How many of its entries' conditions hold (`sh.count@1`): a number from 0 to the number of entries, evaluated once. It costs one node plus the nodes of
   * its tests, so 32 entities is 33 nodes. An entry that cannot be answered is not counted; the count is itself unavailable (or loading) only when every
   * entry in play cannot be answered. Never inside a flow.
   */
  | { type: 'count'; of: CountEntry[] }
  | { type: 'map'; of: Operand; cases: { equals: string | number | boolean; then: Operand }[]; otherwise: Operand }
  | { type: 'math'; op: typeof mathOperations[number]; args: Operand[] }
  | { type: 'object'; fields: Record<string, Operand> }
  | { type: 'list'; items: Operand[] }
  | { type: 'date'; op: typeof dateOperations[number]; from: Operand; to: Operand }
  // The rule value, gated by `sh.rules@1`: the first case whose condition holds, else `otherwise`.
  | { type: 'choose'; cases: { when: Predicate; then: Operand }[]; otherwise: Operand };
export type ObjectOperand = Extract<Operand, { type: 'object' }>;
type PredicateLeaf =
  | { type: 'state'; sourceId: string; path: string[]; in: string[] }
  | { type: 'viewer'; isAdmin?: boolean; userIds?: string[] }
  | { type: 'viewer-person'; in: string[] };
export type Predicate = PredicateLeaf
  | { type: 'numeric'; sourceId: string; path: string[]; above?: Operand; below?: Operand }
  | { type: 'all' | 'any'; of: Predicate[] }
  | { type: 'not'; of: Predicate }
  // Leaves over operands, gated by `sh.conditions@1` outside a flow.
  | { type: 'compare'; op: typeof compareOperations[number]; left: Operand; right: Operand }
  | { type: 'in'; value: Operand; in: Operand[] }
  | { type: 'exists'; value: Operand };
/** A condition: the one name for a predicate, wherever it stands (`visibleWhen`, a flow's `where`, a rule's `when`). */
export type Condition = Predicate;
type FormFlowOperandLeaf = Exclude<OperandLeaf, { type: 'read' }> | {
  type: 'read'; from: { type: 'source'; sourceId: string; path: string[]; key?: { type: 'literal'; value: string } | { type: 'item'; path: string[] } } | { type: 'draft'; key: string }
    | { type: 'result'; operation: string; path: string[] } | { type: 'input' } | { type: 'local-state'; stateId: string };
  as: ReadKind; missing: 'unavailable';
} | { type: 'step'; part: 'number' | 'count' | 'id' };
export type FormFlowOperand = FormFlowOperandLeaf
  | { type:'text'; op:typeof textOperations[number]; of:FormFlowOperand; search?:FormFlowOperand; with?:FormFlowOperand; separator?:FormFlowOperand; start?:FormFlowOperand; end?:FormFlowOperand }
  | { type:'collection'; op:typeof collectionOperations[number]; of?:FormFlowOperand; select?:FormFlowOperand; where?:FormFlowPredicate; path?:string[]; index?:FormFlowOperand; separator?:FormFlowOperand; lists?:FormFlowOperand[]; value?:FormFlowOperand }
  | { type:'calendar'; op:typeof calendarOperations[number]; of:FormFlowOperand; days?:FormFlowOperand; on?:FormFlowOperand; pattern?:string }
  | { type: 'format'; pattern: string; args: Record<string, FormFlowOperand>; formats?: Record<string, FormatSpec> }
  | { type: 'list-includes'; from: { type: 'source'; sourceId: string; path: string[] }; value: FormFlowOperand }
  | { type: 'count'; of: CountEntry<FormFlowPredicate>[] }
  | { type: 'map'; of: FormFlowOperand; cases: { equals: string | number | boolean; then: FormFlowOperand }[]; otherwise: FormFlowOperand }
  | { type: 'math'; op: typeof mathOperations[number]; args: FormFlowOperand[] }
  | { type: 'object'; fields: Record<string, FormFlowOperand> }
  | { type: 'list'; items: FormFlowOperand[] }
  | { type: 'date'; op: typeof dateOperations[number]; from: FormFlowOperand; to: FormFlowOperand }
  | { type: 'choose'; cases: { when: FormFlowPredicate; then: FormFlowOperand }[]; otherwise: FormFlowOperand };
export type FormFlowPredicate = PredicateLeaf
  | { type: 'numeric'; sourceId: string; path: string[]; above?: FormFlowOperand; below?: FormFlowOperand }
  | { type: 'all' | 'any'; of: FormFlowPredicate[] }
  | { type: 'not'; of: FormFlowPredicate }
  | { type: 'compare'; op: typeof compareOperations[number]; left: FormFlowOperand; right: FormFlowOperand }
  | { type: 'in'; value: FormFlowOperand; in: FormFlowOperand[] }
  | { type: 'exists'; value: FormFlowOperand }
  | { type: 'touched'; key: string }
  | { type: 'operation'; id: string; is: ('idle' | 'running' | 'succeeded' | 'failed' | 'skipped')[] };
export type WhenUnknown = typeof whenUnknownPolicies[number];

// MARK: Structure

const sourcePath = z.array(z.string().max(160)).min(1).max(8);
const readKey = z.discriminatedUnion('type', [
  object({ type: z.literal('literal'), value: id }),
  object({ type: z.literal('item'), path: z.array(z.string().max(64)).min(1).max(8) }),
]);
export const formFlowOperandBase: z.ZodType<FormFlowOperand> = z.lazy(() => z.discriminatedUnion('type', [
  object({ type: z.literal('literal'), value: z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.json()), z.record(z.string(), z.json())]) }),
  object({
    type: z.literal('read'), from: z.discriminatedUnion('type', [
      object({ type: z.literal('source'), sourceId: id, path: sourcePath, key: readKey.optional() }),
      object({ type: z.literal('draft'), key: id }),
      object({ type: z.literal('result'), operation: id, path: sourcePath }),
      object({ type: z.literal('input') }),
      object({ type: z.literal('local-state'), stateId: id }),
    ]),
    as: z.enum(['string', 'number', 'boolean', 'entity-id', 'list']), missing: z.literal('unavailable'),
  }),
  object({ type: z.literal('present-arg'), name: parameterName, path: z.array(z.string().max(64)).max(8).optional() }),
  object({ type: z.literal('text'), op: z.enum(textOperations), of: z.lazy(() => formFlowOperandBase), search: z.lazy(() => formFlowOperandBase).optional(), with: z.lazy(() => formFlowOperandBase).optional(), separator: z.lazy(() => formFlowOperandBase).optional(), start: z.lazy(() => formFlowOperandBase).optional(), end: z.lazy(() => formFlowOperandBase).optional() }),
  object({ type: z.literal('collection'), op: z.enum(collectionOperations), of: z.lazy(() => formFlowOperandBase).optional(), select: z.lazy(() => formFlowOperandBase).optional(), where: z.lazy(() => formFlowPredicateBase).optional(), path: z.array(z.string().max(64)).min(1).max(8).optional(), index: z.lazy(() => formFlowOperandBase).optional(), separator: z.lazy(() => formFlowOperandBase).optional(), lists: z.array(z.lazy(() => formFlowOperandBase)).min(2).max(8).optional(), value: z.lazy(() => formFlowOperandBase).optional() }),
  object({ type: z.literal('calendar'), op: z.enum(calendarOperations), of: z.lazy(() => formFlowOperandBase), days: z.lazy(() => formFlowOperandBase).optional(), on: z.lazy(() => formFlowOperandBase).optional(), pattern: z.string().min(1).max(64).optional() }),
  object({ type: z.literal('control'), stopper: id.optional() }),
  object({ type: z.literal('viewer'), field: z.enum(['userId', 'isAdmin', 'personEntityId', 'name']) }),
  object({
    type: z.literal('format'), pattern: z.string().max(2000), args: z.record(z.string(), formFlowOperandBase),
    formats: z.record(z.string(), z.union([
      object({ number: object({ maximumFractionDigits: z.number().int().min(0).max(6), minimumFractionDigits: z.number().int().min(0).max(6).optional() }) }),
      object({ date: object({ style: z.enum(dateStyles) }) }),
      object({ text: object({ case: z.enum(textCases) }) }),
      object({ duration: object({ style: z.enum(durationStyles), unit: z.enum(durationUnits).optional() }) }),
    ])).optional(),
  }),
  object({ type: z.literal('raw-state'), sourceId: id }),
  object({ type: z.literal('last-changed'), sourceId: id }),
  object({ type: z.literal('list-count'), from: object({ type: z.literal('source'), sourceId: id, path: sourcePath }) }),
  object({ type: z.literal('list-includes'), from: object({ type: z.literal('source'), sourceId: id, path: sourcePath }), value: formFlowOperandBase }),
  object({
    type: z.literal('count'),
    of: z.array(object({
      test: formFlowPredicateBase,
      viewer: object({ personEntityIds: z.array(z.string().min(1).max(255)).min(1).max(MAX_COUNT_ENTRIES) }).optional(),
    })).min(1).max(MAX_COUNT_ENTRIES),
  }),
  object({
    type: z.literal('map'), of: formFlowOperandBase,
    cases: z.array(object({ equals: z.union([z.string(), z.number(), z.boolean()]), then: formFlowOperandBase })).max(32),
    otherwise: formFlowOperandBase,
  }),
  object({ type: z.literal('math'), op: z.enum(mathOperations), args: z.array(formFlowOperandBase).max(8) }),
  object({ type: z.literal('object'), fields: z.record(z.string(), formFlowOperandBase) }),
  object({ type: z.literal('list'), items: z.array(formFlowOperandBase).max(64) }),
  object({ type: z.literal('item'), path: z.array(z.string().max(64)).min(0).max(8) }),
  object({ type: z.literal('param'), name: parameterName }),
  object({ type: z.literal('clock'), part: z.enum(clockParts) }),
  object({ type: z.literal('date'), op: z.enum(dateOperations), from: formFlowOperandBase, to: formFlowOperandBase }),
  object({ type: z.literal('index') }),
  object({ type: z.literal('section'), field: z.enum(['key', 'count', 'index']) }),
  object({ type: z.literal('step'), part: z.enum(['number', 'count', 'id']) }),
  object({
    type: z.literal('choose'), cases: z.array(object({ when: formFlowPredicateBase, then: formFlowOperandBase })).min(1).max(MAX_RULE_CASES), otherwise: formFlowOperandBase,
  }),
]));
export const formFlowPredicateBase: z.ZodType<FormFlowPredicate> = z.lazy(() => z.discriminatedUnion('type', [
  object({ type: z.literal('state'), sourceId: id, path: sourcePath, in: z.array(text(160)).min(1).max(32) }),
  object({ type: z.literal('numeric'), sourceId: id, path: sourcePath, above: formFlowOperandBase.optional(), below: formFlowOperandBase.optional() }),
  object({ type: z.literal('viewer'), isAdmin: z.boolean().optional(), userIds: z.array(text(160)).min(1).max(32).optional() }),
  object({ type: z.literal('viewer-person'), in: z.array(text(160)).min(1).max(32) }),
  object({ type: z.enum(['all', 'any']), of: z.array(formFlowPredicateBase).min(1).max(16) }),
  object({ type: z.literal('not'), of: formFlowPredicateBase }),
  object({ type: z.literal('compare'), op: z.enum(compareOperations), left: formFlowOperandBase, right: formFlowOperandBase }),
  object({ type: z.literal('in'), value: formFlowOperandBase, in: z.array(formFlowOperandBase).min(1).max(16) }),
  object({ type: z.literal('exists'), value: formFlowOperandBase }),
  object({ type: z.literal('touched'), key: id }),
  object({ type: z.literal('operation'), id, is: z.array(z.enum(['idle', 'running', 'succeeded', 'failed', 'skipped'])).min(1).max(5) }),
]));
// The shared shape intentionally accepts flow-only tags so the semantic checker can report invalid_combination at the native parser's pointer.
export const operandBase = formFlowOperandBase as z.ZodType<Operand>;
export const predicateBase = formFlowPredicateBase as z.ZodType<Predicate>;
const objectOperand = object({ type: z.literal('object'), fields: z.record(z.string(), operandBase) });
export const confirmationSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('policy') }),
  object({
    type: z.literal('additional'), style: z.enum(['alert', 'dialog']), title: text(240),
    message: text(2000, true).optional(), confirmLabel: text(240), cancelLabel: z.literal('Cancel'), destructive: z.boolean(),
    exemptUserIds: z.array(text(160)).min(1).max(32).optional(),
    /** Ask only when this holds (`sh.confirm-when@1`); with none, always ask. A condition that cannot be answered asks. */
    when: predicateBase.optional(),
  }),
]);
const legacyOptimistic = object({ sourceId: id, value: text(160), revertAfterSeconds: z.number().min(.1).max(60), failsOnTimeout: z.boolean(), revertMs: z.number().optional() });
const optimisticPolicy = { revertMs: z.number().int().min(100).max(300_000), revertAfterSeconds: z.number().optional(), clearOn: z.enum(['confirmation', 'liveChange']).optional(), failsOnTimeout: z.boolean().optional() };
const optimisticKey = object({ field: text(160), value: formFlowOperandBase });
const optimisticTarget = object({ type: z.literal('pipeline-item'), sourceId: id, key: optimisticKey });
const optimisticEntryUnion = z.union([
  legacyOptimistic,
  object({ ...optimisticPolicy, target: object({ type: z.literal('ha-entity'), sourceId: id, path: z.array(text(160)).min(1).max(8) }), value: formFlowOperandBase }),
  object({ ...optimisticPolicy, target: optimisticTarget, op: z.literal('patch'), fields: z.record(text(160), formFlowOperandBase) }),
  object({ ...optimisticPolicy, target: optimisticTarget, op: z.literal('insert'), item: object({ type: z.literal('object'), fields: z.record(text(160), formFlowOperandBase) }), at: z.enum(['start', 'end']) }),
  object({ ...optimisticPolicy, target: optimisticTarget, op: z.literal('remove') }),
  object({ target: object({ type: z.literal('local-state'), stateId: id }), value: z.union([localValueSchema, formFlowOperandBase]), revertMs: z.number().optional(), revertAfterSeconds: z.number().optional() }),
]);
export const optimisticEntrySchema = z.unknown().superRefine((entry, context) => {
  if (!entry || typeof entry !== 'object' || !('target' in entry) || !entry.target || typeof entry.target !== 'object' || !('type' in entry.target) || !['ha-entity', 'pipeline-item'].includes(String(entry.target.type)) || !('revertMs' in entry) || typeof entry.revertMs !== 'number' || Number.isInteger(entry.revertMs)) return;
  context.addIssue({ code: 'custom', path: ['revertMs'], message: 'invalid_value', params: { shCode: 'invalid_value' } });
}).pipe(optimisticEntryUnion);
const callServiceBase = object({
  type: z.literal('call-service'),
  domain: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), service: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  target: object({
    entity_id: operandBase.optional(), device_id: operandBase.optional(), area_id: operandBase.optional(),
    floor_id: operandBase.optional(), label_id: operandBase.optional(),
  }).optional(),
  data: objectOperand.optional(),
  optimistic: z.array(optimisticEntrySchema).max(16).optional(),
  confirmation: confirmationSchema.optional(),
  feedback: z.literal('policy').optional(),
  timeoutSeconds: z.number().int().min(1).max(60).optional(),
});
export type CallService = z.infer<typeof callServiceBase>;
export type CallConfirmation = z.infer<typeof confirmationSchema>;

// MARK: Parser port

/**
 * Where `item` and `index` may stand in a document's slots (`sh.repeat@1`): inside the template of a `repeat`, whose records have `shape`. A `placeholder`
 * template has no record, so `item` is refused there and `index` stays. `lenient` is the schema's own pass, which leaves the decision to the compiler's
 * walk (it knows where a node sits); an absent scope refuses both.
 */
export type ItemScope = { shape: Shape; placeholder?: boolean; section?: boolean } | 'lenient';

/** What a walk over an authored expression found, beyond the issues. */
export interface ExpressionFacts {
  issues: CompositionIssue[];
  /** Sources named by a read or a predicate, for the compiler's reference checks. */
  references: { sourceId: string; path: string[]; pointer: string; kind: ReadKind | undefined;
    key?: { type: 'literal'; value: string } | { type: 'item'; path: string[] };
    /** Set for `raw-state`, `last-changed` and the list reads, which stand only on an `ha-entity` source; `list` also needs an attribute path. */ entityOnly?: 'raw' | 'changed' | 'list' }[];
  optimisticReferences: { sourceId: string; pointer: string; target?: 'ha-entity' | 'pipeline-item' | 'local-state'; path?: string[]; field?: string }[];
  usedOperands: boolean;
  usesControl: boolean;
  /** Capability names (without `sh.` and `@1`) the walk found beyond the base grammar: `pipeline-operands`, `conditions`, `rules`. */
  needs: Set<string>;
  presentArgs?: { name: string; path: string[]; pointer: string }[];
  localStates?: string[];
  localReads?: { stateId: string; kind: ReadKind; pointer: string }[];
}

export type BudgetScopeKind = 'expression' | 'predicate' | 'flow-operand' | 'flow-condition';
/** Synchronous, read-only snapshots of actual checker visits, not a second AST walk. Null limits/remaining mean uncapped. */
export type BudgetAccountingEvent =
  | { readonly type: 'scope'; readonly scopeId: string; readonly kind: BudgetScopeKind; readonly pointer: string; readonly nodeLimit: number | null; readonly depthLimit: number | null }
  // Cumulative scope snapshots: attempts include refused entries; charges exclude them.
  | { readonly type: 'node'; readonly scopeId: string; readonly pointer: string; readonly depth: number; readonly charged: boolean;
    readonly nodes: number; readonly attemptedNodes: number; readonly maxDepth: number; readonly maxChargedDepth: number; readonly remaining: number | null }
  | { readonly type: 'condition-budget'; readonly action: 'reset' | 'restore'; readonly pointer: string;
    readonly previousScopeId: string; readonly scopeId: string; readonly previousRemaining: number | null; readonly remaining: number | null }
  | { readonly type: 'rule-cases'; readonly pointer: string; readonly count: number; readonly limit: number }
  | { readonly type: 'steps'; readonly scopeId: string; readonly pointer: string; readonly count: number; readonly limit: number }
  /** A structural refusal with no safely traversable Checker root. No partial traversal events are retained. */
  | { readonly type: 'schema-limit'; readonly pointer: string; readonly count: number; readonly limit: number;
    readonly direction: 'minimum' | 'maximum'; readonly partial: true };
export type BudgetAccountingObserver = (event: BudgetAccountingEvent) => void;

export function expressionPathIssues(path: readonly string[], pointer: string, code: CompositionIssue['code'] = 'invalid_reference'): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  path.forEach((segment, index) => {
    if (new TextEncoder().encode(segment).length > 160 || ['__proto__', 'prototype', 'constructor'].includes(segment)
      || !/^[A-Za-z0-9_-]+$/.test(segment) || /^\d+$/.test(segment)) issues.push({ code, pointer: `${pointer}/${index}` });
  });
  return issues;
}

/** Observer-only state shared by the expression and flow checkers. Never constructed on the unobserved path. */
export class BudgetAccountingScope {
  readonly id: string;
  private nodes = 0;
  private attemptedNodes = 0;
  private maxDepth = 0;
  private maxChargedDepth = 0;
  constructor(readonly observer: BudgetAccountingObserver, kind: BudgetScopeKind, pointer: string, nodeLimit: number | null, depthLimit: number | null, scopeId = `${kind}:${pointer}`) {
    this.id = scopeId;
    reportAccounting(observer, { type: 'scope', scopeId: this.id, kind, pointer, nodeLimit, depthLimit });
  }
  enter(pointer: string, depth: number, charged: boolean, remaining: number) {
    this.attemptedNodes += 1;
    this.maxDepth = Math.max(this.maxDepth, depth);
    if (charged) { this.nodes += 1; this.maxChargedDepth = Math.max(this.maxChargedDepth, depth); }
    reportAccounting(this.observer, { type: 'node', scopeId: this.id, pointer, depth, charged, nodes: this.nodes, attemptedNodes: this.attemptedNodes,
      maxDepth: this.maxDepth, maxChargedDepth: this.maxChargedDepth, remaining: Number.isFinite(remaining) ? remaining : null });
  }
}

// Synchronous observation is scoped and reentrant; unobserved instances need neither fields nor WeakMap lookups.
let accountingChecker: Checker | undefined;
let checkerAccounting: { observer: BudgetAccountingObserver; expression?: BudgetAccountingScope; predicate?: BudgetAccountingScope } | undefined;
function observing<T>(checker: Checker, observer: BudgetAccountingObserver, run: () => T): T {
  const previousChecker = accountingChecker, previous = checkerAccounting;
  accountingChecker = checker; checkerAccounting = { observer };
  try { return run(); }
  finally { accountingChecker = previousChecker; checkerAccounting = previous; }
}

/** Walks operands, predicates and calls with the app parser's budget, depth, text and combination rules. */
class Checker implements ExpressionFacts {
  issues: CompositionIssue[] = [];
  references: ExpressionFacts['references'] = [];
  optimisticReferences: ExpressionFacts['optimisticReferences'] = [];
  usedOperands = false;
  usesControl = false;
  needs = new Set<string>();
  presentArgs: NonNullable<ExpressionFacts['presentArgs']> = [];
  localStates: string[] = [];
  localReads: NonNullable<ExpressionFacts['localReads']> = [];
  private inLambda = false;
  private budget = 0;
  /** Nodes left for the condition being walked; unlimited for a document predicate, whose shipped limits are the operand ones. */
  private conditionBudget = Number.POSITIVE_INFINITY;
  /** `flow` is true inside a Data Flow; `"form"` is the form-flow scope with its draft/result/input expressions. */
  /**
   * `controlStoppers` is the stopper ids of a dial control's one call (`sh.dial-control@1`): there every `control` names one of them. `'any'` is the
   * schema's own pass, which leaves that to the compiler. Absent, a `control` names none (a bound control, a swipe, or a stopper's own call).
   */
  constructor(private readonly allowControl: boolean, private readonly flow: boolean | 'form' | 'action' = false, private readonly scope?: ItemScope, private readonly controlStoppers?: readonly string[] | 'any') {}
  add(code: CompositionIssue['code'], pointer: string) { this.issues.push({ code, pointer }); }
  start(nodes: number, pointer: string) {
    this.budget = nodes;
    const accounting = accountingChecker === this ? checkerAccounting : undefined;
    if (accounting) {
      accounting.expression = new BudgetAccountingScope(accounting.observer, 'expression', pointer, nodes, MAX_EXPRESSION_DEPTH);
      accounting.predicate = new BudgetAccountingScope(accounting.observer, 'predicate', pointer, null, null, `predicate:${pointer}:initial`);
    }
  }
  beginCondition(pointer: string) {
    const accounting = accountingChecker === this ? checkerAccounting : undefined;
    if (accounting) {
      const previousScopeId = accounting.predicate!.id;
      accounting.predicate = new BudgetAccountingScope(accounting.observer, 'predicate', pointer, MAX_CONDITION_NODES, MAX_CONDITION_DEPTH);
      reportAccounting(accounting.observer, { type: 'condition-budget', action: 'reset', pointer, previousScopeId, scopeId: accounting.predicate.id,
        previousRemaining: Number.isFinite(this.conditionBudget) ? this.conditionBudget : null, remaining: MAX_CONDITION_NODES });
    }
    this.conditionBudget = MAX_CONDITION_NODES;
  }
  private enter(pointer: string, depth: number): boolean {
    const accounting = accountingChecker === this ? checkerAccounting : undefined;
    if (depth > MAX_EXPRESSION_DEPTH || this.budget <= 0) {
      accounting?.expression!.enter(pointer, depth, false, this.budget);
      this.add('limit_exceeded', pointer); return false;
    }
    this.budget -= 1;
    accounting?.expression!.enter(pointer, depth, true, this.budget);
    return true;
  }
  operand(value: FormFlowOperand, pointer: string, depth: number) {
    if (!this.enter(pointer, depth)) return;
    this.usedOperands = true;
    const at = (...parts: (string | number)[]) => parts.reduce<string>((base, part) => `${base}/${String(part).replace(/~/g, '~0').replace(/\//g, '~1')}`, pointer);
    switch (value.type) {
      case 'literal': this.literal(value.value, at('value'), 1); break;
      case 'present-arg': this.needs.add('route-arguments'); this.presentArgs.push({ name: value.name, path: value.path ?? [], pointer }); this.path(value.path ?? [], at('path')); break;
      case 'text': case 'collection': case 'calendar': {
        this.needs.add(`${value.type}-ops`);
        const fields: Record<string, (string | number)[]> = value.type === 'text' ? { trim: ['of'], lower: ['of'], upper: ['of'], length: ['of'], contains: ['of','search'], 'starts-with': ['of','search'], replace: ['of','search','with'], split: ['of','separator'], slice: ['of','start','end'] }
          : value.type === 'collection' ? { map: ['of','select'], 'flat-map': ['of','select'], filter: ['of','where'], some: ['of','where'], every: ['of','where'], find: ['of','where','path'], at: ['of','index','path'], join: ['of','separator'], concat: ['lists'], 'toggle-member': ['of','value'] }
          : { 'start-of-day': ['of'], 'add-days': ['of','days'], 'parse-time': ['of','on'], 'format-pattern': ['of','pattern'], weekday: ['of'] };
        const required = fields[value.op] ?? [];
        for (const key of Object.keys(value)) if (!['type','op',...required].includes(key)) this.add('unknown_field', at(key));
        for (const key of required) if (key !== 'end' && key !== 'on' && key !== 'path' && !Object.hasOwn(value,key)) this.add('missing_required', at(key));
        for (const key of Object.keys(value)) {
          if (!required.includes(key)) continue;
          const child = (value as unknown as Record<string, unknown>)[key];
          if (key === 'where') { const previous = this.inLambda; this.inLambda = true; this.beginCondition(at(key)); this.predicate(child as FormFlowPredicate, at(key), depth + 1); this.inLambda = previous; }
          else if (key === 'select') { const previous = this.inLambda; this.inLambda = true; this.operand(child as FormFlowOperand, at(key), depth + 1); this.inLambda = previous; }
          else if (key === 'lists') (child as FormFlowOperand[]).forEach((item, index) => this.operand(item, at(key,index), depth + 1));
          else if (key === 'path') this.path(child as string[], at(key));
          else if (key === 'pattern') { if (!tokensFor(child as string)) this.add('invalid_value', at(key)); }
          else this.operand(child as FormFlowOperand, at(key), depth + 1);
        }
        if (value.type === 'text' && value.op === 'split' && value.separator?.type === 'literal' && value.separator.value === '') this.add('invalid_value', at('separator'));
        break;
      }
      case 'read':
        if (value.from.type === 'source') {
          this.path(value.from.path, at('from', 'path'));
          this.references.push({ sourceId: value.from.sourceId, path: value.from.path, pointer, kind: value.as, ...(value.from.key ? { key: value.from.key } : {}) });
          if (value.from.key) {
            if (this.flow) this.add('invalid_combination', at('from', 'key'));
            if (value.from.key.type === 'item') {
              if (!this.scope) this.add('invalid_combination', at('from', 'key'));
              else if (this.scope !== 'lenient') {
                this.needs.add('repeat');
                const shape = shapeAt(this.scope.shape, value.from.key.path);
                if (this.scope.placeholder || !shape) this.add(this.scope.placeholder ? 'invalid_combination' : 'invalid_reference', at('from', 'key', 'path'));
                else if (shape.kind !== 'string') this.add('binding_type', at('from', 'key'));
              }
            }
          }
          if (value.as === 'list') this.needs.add('collection-ops');
        } else if (value.from.type === 'local-state') {
          if (value.as === 'list') this.needs.add('local-state-list');
          this.localReads.push({ stateId: value.from.stateId, kind: value.as, pointer: at('as') });
          this.needs.add('local-state-read'); this.localStates.push(value.from.stateId);
        } else {
          if (this.flow !== 'form' && !(this.flow === 'action' && value.from.type === 'result')) this.add('invalid_combination', at('from'));
          if (value.from.type === 'result') this.path(value.from.path, at('from', 'path'), 'invalid_value');
        }
        break;
      case 'control':
        if (!this.allowControl || this.flow) this.add('invalid_combination', pointer);
        this.usesControl = true;
        if (value.stopper !== undefined) this.needs.add('dial-control');
        if (this.controlStoppers !== 'any') {
          // Inside a dial control's one call the stopper is required and must be one of the node's; anywhere else it may not stand.
          if (this.controlStoppers === undefined) { if (value.stopper !== undefined) this.add('invalid_combination', at('stopper')); }
          else if (value.stopper === undefined) this.add('invalid_combination', pointer);
          else if (!this.controlStoppers.includes(value.stopper)) this.add('invalid_reference', at('stopper'));
        }
        break;
      case 'viewer': if (value.field === 'name') this.needs.add('viewer-name'); break;
      case 'format': {
        const names = Object.keys(value.args);
        if (names.length > 16) this.add('limit_exceeded', at('args'));
        for (const key of names.sort()) {
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(key)) this.add('invalid_value', at('args', key));
          this.operand(value.args[key], at('args', key), depth + 1);
        }
        let rest = value.pattern;
        for (let open = rest.indexOf('{'); open >= 0; open = rest.indexOf('{')) {
          const close = rest.indexOf('}', open);
          if (close < 0) { this.add('invalid_value', at('pattern')); break; }
          if (!Object.hasOwn(value.args, rest.slice(open + 1, close))) this.add('invalid_reference', at('pattern'));
          rest = rest.slice(close + 1);
        }
        if (!value.pattern.trim()) this.add('invalid_value', at('pattern'));
        for (const key of Object.keys(value.formats ?? {}).sort()) {
          if (!Object.hasOwn(value.args, key)) { this.add('invalid_reference', at('formats', key)); continue; }
          // A date style draws a date or a date and time: text. A kind that is known and is not text cannot be one. Title case draws text too.
          const spec = value.formats![key];
          if ('duration' in spec) {
            // A duration draws a number of seconds (or minutes, for a compact one): text. `unit` only means something to `compact`.
            this.needs.add('duration-format');
            if (spec.duration.unit !== undefined && spec.duration.style !== 'compact') this.add('invalid_combination', at('formats', key, 'duration', 'unit'));
            const kind = operandKind(value.args[key]);
            if (kind !== undefined && kind !== 'number') this.add('binding_type', at('formats', key));
          } else if ('date' in spec || 'text' in spec) {
            // `title` is the pipeline's; `words` stands alone under its own id.
            this.needs.add('text' in spec && spec.text.case === 'words' ? 'text-case-words' : 'pipeline-operands');
            if ('date' in spec && flowExtrasDateStyles.includes(spec.date.style)) this.needs.add('flow-extras');
            const kind = operandKind(value.args[key]);
            if (kind !== undefined && kind !== 'string') this.add('binding_type', at('formats', key));
          } else if (spec.number.minimumFractionDigits !== undefined) {
            // A fixed count of fraction digits: it cannot exceed the most the number may have.
            this.needs.add('pipeline-operands');
            if (spec.number.minimumFractionDigits > spec.number.maximumFractionDigits) this.add('invalid_combination', at('formats', key, 'number', 'minimumFractionDigits'));
          }
        }
        break;
      }
      case 'raw-state':
        this.needs.add('raw-state');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.references.push({ sourceId: value.sourceId, path: ['state'], pointer, kind: undefined, entityOnly: 'raw' });
        break;
      case 'last-changed':
        this.needs.add('entity-time');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.references.push({ sourceId: value.sourceId, path: ['state'], pointer, kind: undefined, entityOnly: 'changed' });
        break;
      case 'list-count': case 'list-includes':
        this.needs.add('list-read');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.path(value.from.path, at('from', 'path'));
        this.references.push({ sourceId: value.from.sourceId, path: value.from.path, pointer, kind: 'string', entityOnly: 'list' });
        if (value.type === 'list-includes') {
          this.operand(value.value, at('value'), depth + 1);
          // Items are compared as scalars: a list or an object cannot be one.
          if (operandKind(value.value) === 'structure') this.add('binding_type', at('value'));
        }
        break;
      case 'count': {
        this.needs.add('count');
        // The tests read sources of the document, which a Data Flow does not have: its reads are its own. A form flow has them.
        if (this.flow === true) this.add('invalid_combination', pointer);
        if (!value.of.length || value.of.length > MAX_COUNT_ENTRIES) this.add('limit_exceeded', at('of'));
        const outer = this.conditionBudget;
        const accounting = accountingChecker === this ? checkerAccounting : undefined;
        const outerScope = accounting?.predicate;
        value.of.forEach((entry, index) => {
          // Each test has the condition budget a rule's case has.
          this.beginCondition(accounting ? at('of', index, 'test') : '');
          this.predicate(entry.test, at('of', index, 'test'), depth + 1, 1);
          entry.viewer?.personEntityIds.forEach((person, slot) => {
            if (!PERSON_ENTITY_ID.test(person)) this.add('invalid_value', at('of', index, 'viewer', 'personEntityIds', slot));
          });
        });
        if (accounting) {
          reportAccounting(accounting.observer, { type: 'condition-budget', action: 'restore', pointer, previousScopeId: accounting.predicate!.id,
            scopeId: outerScope!.id, previousRemaining: Number.isFinite(this.conditionBudget) ? this.conditionBudget : null, remaining: Number.isFinite(outer) ? outer : null });
          accounting.predicate = outerScope;
        }
        this.conditionBudget = outer;
        break;
      }
      case 'map':
        this.operand(value.of, at('of'), depth + 1);
        this.operand(value.otherwise, at('otherwise'), depth + 1);
        if (!value.cases.length || value.cases.length > 32) this.add('limit_exceeded', at('cases'));
        value.cases.forEach((entry, index) => this.operand(entry.then, at('cases', index, 'then'), depth + 1));
        break;
      case 'math': {
        const [low, high] = mathArity[value.op];
        if (value.op === 'truncate') this.needs.add('math-truncate');
        if (value.args.length < low || value.args.length > high) this.add('invalid_combination', at('args'));
        value.args.forEach((arg, index) => this.operand(arg, at('args', index), depth + 1));
        break;
      }
      case 'object': {
        const keys = Object.keys(value.fields);
        if (keys.length > 64) this.add('limit_exceeded', at('fields'));
        for (const key of keys.sort()) {
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key)) this.add('invalid_value', at('fields', key));
          this.operand(value.fields[key], at('fields', key), depth + 1);
        }
        break;
      }
      case 'list':
        if (value.items.length > 64) this.add('limit_exceeded', at('items'));
        value.items.forEach((item, index) => this.operand(item, at('items', index), depth + 1));
        break;
      case 'item':
        this.needs.add('pipeline-operands');
        if (this.flow === true || this.inLambda) { /* a Data Flow's own scope */ }
        else if (this.flow === 'form') this.add('invalid_combination', pointer);
        else if (this.scope === 'lenient') this.needs.add('repeat');
        else if (this.scope?.section) this.add('invalid_combination', pointer);
        else if (this.scope) {
          this.needs.add('repeat');
          if (this.scope.placeholder || !shapeAt(this.scope.shape, value.path)) this.add(this.scope.placeholder ? 'invalid_combination' : 'invalid_reference', this.scope.placeholder ? pointer : at('path'));
        } else this.add('invalid_combination', pointer);
        this.path(value.path, at('path'));
        break;
      case 'index':
        this.needs.add('repeat');
        if (this.flow === 'form' || (!this.flow && !this.scope && !this.inLambda) || this.scope && this.scope !== 'lenient' && this.scope.section) this.add('invalid_combination', pointer);
        break;
      case 'section':
        this.needs.add('repeat-collection');
        if (this.flow || this.scope !== 'lenient' && !this.scope?.section) this.add('invalid_combination', pointer);
        break;
      case 'param':
        this.needs.add('pipeline-operands');
        if (!this.flow) this.add('invalid_combination', pointer);
        break;
      case 'clock':
        this.needs.add('pipeline-operands');
        // The second clock is the page's own 1 Hz tick; a Data Flow runs once on the minute clock it is given, and a form flow
        // evaluates on its own changes, never on a tick.
        if (value.part === 'now-second') { this.needs.add('countdown'); if (this.flow) this.add('invalid_combination', pointer); }
        break;
      case 'date':
        this.needs.add('pipeline-operands');
        if (value.op === 'progress') this.needs.add('flow-extras');
        if (value.op === 'seconds-between') this.needs.add('countdown');
        this.operand(value.from, at('from'), depth + 1);
        this.operand(value.to, at('to'), depth + 1);
        break;
      case 'step':
        if (this.flow !== 'form') this.add('invalid_combination', pointer);
        break;
      case 'choose': {
        this.needs.add('rules');
        const accounting = accountingChecker === this ? checkerAccounting : undefined;
        if (accounting) reportAccounting(accounting.observer, { type: 'rule-cases', pointer: at('cases'), count: value.cases.length, limit: MAX_RULE_CASES });
        if (!value.cases.length || value.cases.length > MAX_RULE_CASES) this.add('limit_exceeded', at('cases'));
        value.cases.forEach((entry, index) => {
          this.beginCondition(accounting ? at('cases', index, 'when') : '');
          this.predicate(entry.when, at('cases', index, 'when'), depth + 1, 1);
          this.operand(entry.then, at('cases', index, 'then'), depth + 1);
        });
        this.operand(value.otherwise, at('otherwise'), depth + 1);
        // The branches of a rule give one kind: a mismatch is reported at the second branch that disagrees.
        const kinds = [...value.cases.map((entry, index) => [operandKind(entry.then), at('cases', index, 'then')] as const), [operandKind(value.otherwise), at('otherwise')] as const];
        const first = kinds.find(([kind]) => kind !== undefined);
        if (first) for (const [kind, where] of kinds) if (kind !== undefined && kind !== first[0]) { this.add('binding_type', where); break; }
        break;
      }
    }
  }
  private literal(value: unknown, pointer: string, depth: number): void {
    if (typeof value === 'string') { if (value.length > 2000) this.add('limit_exceeded', pointer); return; }
    if (typeof value === 'number') { if (!Number.isFinite(value)) this.add('invalid_value', pointer); return; }
    if (typeof value === 'boolean') return;
    if (value === null || value === undefined) { this.add('invalid_value', pointer); return; }
    const entries: [string, unknown][] = Array.isArray(value) ? value.map((item, index) => [String(index), item])
      : Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : 1);
    if (depth > 4 || entries.length > 64) { this.add('limit_exceeded', pointer); return; }
    for (const [key, item] of entries) this.literal(item, `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, depth + 1);
  }
  private path(path: string[], pointer: string, code: CompositionIssue['code'] = 'invalid_reference') {
    this.issues.push(...expressionPathIssues(path, pointer, code));
  }
  predicate(value: FormFlowPredicate, pointer: string, depth: number, conditionDepth = 1) {
    if (!this.enter(pointer, depth)) return;
    const accounting = accountingChecker === this ? checkerAccounting : undefined;
    if (this.conditionBudget !== Number.POSITIVE_INFINITY && (conditionDepth > MAX_CONDITION_DEPTH || this.conditionBudget <= 0)) {
      accounting?.predicate!.enter(pointer, conditionDepth, false, this.conditionBudget);
      this.add('limit_exceeded', pointer); return;
    }
    this.conditionBudget -= 1;
    accounting?.predicate!.enter(pointer, conditionDepth, true, this.conditionBudget);
    switch (value.type) {
      case 'state':
        this.path(value.path, `${pointer}/path`);
        this.references.push({ sourceId: value.sourceId, path: value.path, pointer, kind: undefined });
        break;
      case 'numeric':
        if (value.above === undefined && value.below === undefined) { this.add('invalid_combination', pointer); return; }
        this.path(value.path, `${pointer}/path`);
        this.references.push({ sourceId: value.sourceId, path: value.path, pointer, kind: undefined });
        if (value.above) this.operand(value.above, `${pointer}/above`, depth + 1);
        if (value.below) this.operand(value.below, `${pointer}/below`, depth + 1);
        break;
      case 'viewer':
        if (value.isAdmin === undefined && value.userIds === undefined) this.add('invalid_combination', pointer);
        break;
      case 'viewer-person': break;
      case 'all': case 'any':
        value.of.forEach((part, index) => this.predicate(part, `${pointer}/of/${index}`, depth + 1, conditionDepth + 1));
        break;
      case 'not': this.predicate(value.of, `${pointer}/of`, depth + 1, conditionDepth + 1); break;
      case 'compare': {
        this.needs.add('conditions');
        this.operand(value.left, `${pointer}/left`, depth + 1);
        this.operand(value.right, `${pointer}/right`, depth + 1);
        const [a, b] = [operandKind(value.left), operandKind(value.right)];
        // `above` and `below` take numbers; `before` and `after` take date text.
        const want = value.op === 'above' || value.op === 'below' ? 'number' : value.op === 'before' || value.op === 'after' ? 'string' : undefined;
        if (want && ((a && a !== want) || (b && b !== want))) this.add('binding_type', `${pointer}/${a && a !== want ? 'left' : 'right'}`);
        else if (!want && a && b && a !== b && a !== 'structure' && b !== 'structure') this.add('binding_type', `${pointer}/right`);
        break;
      }
      case 'in':
        this.needs.add('conditions');
        this.operand(value.value, `${pointer}/value`, depth + 1);
        value.in.forEach((part, index) => this.operand(part, `${pointer}/in/${index}`, depth + 1));
        break;
      case 'exists': this.needs.add('conditions'); this.operand(value.value, `${pointer}/value`, depth + 1); break;
      case 'touched':
        this.needs.add('conditions');
        if (this.flow !== 'form') this.add('invalid_combination', pointer);
        break;
      case 'operation':
        this.needs.add('conditions');
        if (this.flow !== 'form' && this.flow !== 'action') this.add('invalid_combination', pointer);
        break;
    }
  }
  call(value: CallService, pointer: string) {
    this.start(MAX_CALL_NODES, pointer);
    if (value.data) this.operand(value.data, `${pointer}/data`, 1);
    const target = Object.entries(value.target ?? {}).sort(([a], [b]) => a < b ? -1 : 1);
    if (value.target && !target.length) this.add('invalid_value', `${pointer}/target`);
    for (const [key, operand] of target) {
      const at = `${pointer}/target/${key}`;
      if (!operand) continue;
      this.operand(operand, at, 1);
      if (operand.type === 'literal' && !isIdentifier(operand.value)) this.add('invalid_value', `${at}/value`);
      if (value.data && Object.hasOwn(value.data.fields, key)) this.add('invalid_combination', at);
    }
    value.optimistic?.forEach((entry, index) => {
      const at = `${pointer}/optimistic/${index}`;
      if ('revertMs' in entry && 'revertAfterSeconds' in entry) this.add('invalid_value', `${at}/revertAfterSeconds`);
      if ('target' in entry && entry.target.type === 'local-state' && ('revertMs' in entry || 'revertAfterSeconds' in entry) && !('revertMs' in entry && 'revertAfterSeconds' in entry)) this.add('invalid_combination', at);
      if ('sourceId' in entry) this.optimisticReferences.push({ sourceId: entry.sourceId, pointer: `${at}/sourceId` });
      else if (entry.target.type === 'local-state') {
        this.optimisticReferences.push({ sourceId: entry.target.stateId, pointer: `${at}/target/stateId`, target: 'local-state' });
        if ('value' in entry && 'type' in entry.value && ['literal', 'read', 'format', 'math', 'choose', 'control', 'viewer', 'object', 'list', 'map', 'count', 'list-includes', 'list-count', 'raw-state', 'last-changed', 'clock', 'date', 'index', 'item', 'param', 'step'].includes(entry.value.type)) this.operand(entry.value as FormFlowOperand, `${at}/value`, 1);
      } else if (entry.target.type === 'ha-entity') {
        this.optimisticReferences.push({ sourceId: entry.target.sourceId, pointer: `${at}/target/sourceId`, target: 'ha-entity', path: entry.target.path });
        if ('value' in entry) this.operand(entry.value as FormFlowOperand, `${at}/value`, 1);
      } else {
        this.optimisticReferences.push({ sourceId: entry.target.sourceId, pointer: `${at}/target/sourceId`, target: 'pipeline-item', field: entry.target.key.field });
        this.operand(entry.target.key.value, `${at}/target/key/value`, 1);
        if ('op' in entry && entry.op === 'patch') for (const [key, val] of Object.entries(entry.fields)) this.operand(val as FormFlowOperand, `${at}/fields/${key}`, 1);
        if ('op' in entry && entry.op === 'insert') this.operand(entry.item, `${at}/item`, 1);
      }
    });
    if (value.confirmation?.type === 'additional' && !value.confirmation.cancelLabel) this.add('invalid_value', `${pointer}/confirmation/cancelLabel`);
    if (value.confirmation?.type === 'additional' && value.confirmation.when) {
      this.needs.add('confirm-when');
      const at = `${pointer}/confirmation/when`;
      this.beginCondition(at);
      this.predicate(value.confirmation.when, at, 1);
    }
  }
}
// BEGIN GENERATED PLAIN CHECKER
// Generated by scripts/generate-expression-checker.mjs; edit the canonical Checker above.
const PlainChecker = class Checker implements ExpressionFacts {
  issues: CompositionIssue[] = [];
  references: ExpressionFacts['references'] = [];
  optimisticReferences: ExpressionFacts['optimisticReferences'] = [];
  usedOperands = false;
  usesControl = false;
  needs = new Set<string>();
  presentArgs: NonNullable<ExpressionFacts['presentArgs']> = [];
  localStates: string[] = [];
  localReads: NonNullable<ExpressionFacts['localReads']> = [];
  private inLambda = false;
  private budget = 0;
  /** Nodes left for the condition being walked; unlimited for a document predicate, whose shipped limits are the operand ones. */
  private conditionBudget = Number.POSITIVE_INFINITY;
  /** `flow` is true inside a Data Flow; `"form"` is the form-flow scope with its draft/result/input expressions. */
  /**
   * `controlStoppers` is the stopper ids of a dial control's one call (`sh.dial-control@1`): there every `control` names one of them. `'any'` is the
   * schema's own pass, which leaves that to the compiler. Absent, a `control` names none (a bound control, a swipe, or a stopper's own call).
   */
  constructor(private readonly allowControl: boolean, private readonly flow: boolean | 'form' | 'action' = false, private readonly scope?: ItemScope, private readonly controlStoppers?: readonly string[] | 'any') {}
  add(code: CompositionIssue['code'], pointer: string) { this.issues.push({ code, pointer }); }
  start(nodes: number, pointer: string) {
    this.budget = nodes;
  }
  beginCondition(pointer: string) {
    this.conditionBudget = MAX_CONDITION_NODES;
  }
  private enter(pointer: string, depth: number): boolean {
    if (depth > MAX_EXPRESSION_DEPTH || this.budget <= 0) {
      this.add('limit_exceeded', pointer); return false;
    }
    this.budget -= 1;
    return true;
  }
  operand(value: FormFlowOperand, pointer: string, depth: number) {
    if (!this.enter(pointer, depth)) return;
    this.usedOperands = true;
    const at = (...parts: (string | number)[]) => parts.reduce<string>((base, part) => `${base}/${String(part).replace(/~/g, '~0').replace(/\//g, '~1')}`, pointer);
    switch (value.type) {
      case 'literal': this.literal(value.value, at('value'), 1); break;
      case 'present-arg': this.needs.add('route-arguments'); this.presentArgs.push({ name: value.name, path: value.path ?? [], pointer }); this.path(value.path ?? [], at('path')); break;
      case 'text': case 'collection': case 'calendar': {
        this.needs.add(`${value.type}-ops`);
        const fields: Record<string, (string | number)[]> = value.type === 'text' ? { trim: ['of'], lower: ['of'], upper: ['of'], length: ['of'], contains: ['of','search'], 'starts-with': ['of','search'], replace: ['of','search','with'], split: ['of','separator'], slice: ['of','start','end'] }
          : value.type === 'collection' ? { map: ['of','select'], 'flat-map': ['of','select'], filter: ['of','where'], some: ['of','where'], every: ['of','where'], find: ['of','where','path'], at: ['of','index','path'], join: ['of','separator'], concat: ['lists'], 'toggle-member': ['of','value'] }
          : { 'start-of-day': ['of'], 'add-days': ['of','days'], 'parse-time': ['of','on'], 'format-pattern': ['of','pattern'], weekday: ['of'] };
        const required = fields[value.op] ?? [];
        for (const key of Object.keys(value)) if (!['type','op',...required].includes(key)) this.add('unknown_field', at(key));
        for (const key of required) if (key !== 'end' && key !== 'on' && key !== 'path' && !Object.hasOwn(value,key)) this.add('missing_required', at(key));
        for (const key of Object.keys(value)) {
          if (!required.includes(key)) continue;
          const child = (value as unknown as Record<string, unknown>)[key];
          if (key === 'where') { const previous = this.inLambda; this.inLambda = true; this.beginCondition(at(key)); this.predicate(child as FormFlowPredicate, at(key), depth + 1); this.inLambda = previous; }
          else if (key === 'select') { const previous = this.inLambda; this.inLambda = true; this.operand(child as FormFlowOperand, at(key), depth + 1); this.inLambda = previous; }
          else if (key === 'lists') (child as FormFlowOperand[]).forEach((item, index) => this.operand(item, at(key,index), depth + 1));
          else if (key === 'path') this.path(child as string[], at(key));
          else if (key === 'pattern') { if (!tokensFor(child as string)) this.add('invalid_value', at(key)); }
          else this.operand(child as FormFlowOperand, at(key), depth + 1);
        }
        if (value.type === 'text' && value.op === 'split' && value.separator?.type === 'literal' && value.separator.value === '') this.add('invalid_value', at('separator'));
        break;
      }
      case 'read':
        if (value.from.type === 'source') {
          this.path(value.from.path, at('from', 'path'));
          this.references.push({ sourceId: value.from.sourceId, path: value.from.path, pointer, kind: value.as, ...(value.from.key ? { key: value.from.key } : {}) });
          if (value.from.key) {
            if (this.flow) this.add('invalid_combination', at('from', 'key'));
            if (value.from.key.type === 'item') {
              if (!this.scope) this.add('invalid_combination', at('from', 'key'));
              else if (this.scope !== 'lenient') {
                this.needs.add('repeat');
                const shape = shapeAt(this.scope.shape, value.from.key.path);
                if (this.scope.placeholder || !shape) this.add(this.scope.placeholder ? 'invalid_combination' : 'invalid_reference', at('from', 'key', 'path'));
                else if (shape.kind !== 'string') this.add('binding_type', at('from', 'key'));
              }
            }
          }
          if (value.as === 'list') this.needs.add('collection-ops');
        } else if (value.from.type === 'local-state') {
          if (value.as === 'list') this.needs.add('local-state-list');
          this.localReads.push({ stateId: value.from.stateId, kind: value.as, pointer: at('as') });
          this.needs.add('local-state-read'); this.localStates.push(value.from.stateId);
        } else {
          if (this.flow !== 'form' && !(this.flow === 'action' && value.from.type === 'result')) this.add('invalid_combination', at('from'));
          if (value.from.type === 'result') this.path(value.from.path, at('from', 'path'), 'invalid_value');
        }
        break;
      case 'control':
        if (!this.allowControl || this.flow) this.add('invalid_combination', pointer);
        this.usesControl = true;
        if (value.stopper !== undefined) this.needs.add('dial-control');
        if (this.controlStoppers !== 'any') {
          // Inside a dial control's one call the stopper is required and must be one of the node's; anywhere else it may not stand.
          if (this.controlStoppers === undefined) { if (value.stopper !== undefined) this.add('invalid_combination', at('stopper')); }
          else if (value.stopper === undefined) this.add('invalid_combination', pointer);
          else if (!this.controlStoppers.includes(value.stopper)) this.add('invalid_reference', at('stopper'));
        }
        break;
      case 'viewer': if (value.field === 'name') this.needs.add('viewer-name'); break;
      case 'format': {
        const names = Object.keys(value.args);
        if (names.length > 16) this.add('limit_exceeded', at('args'));
        for (const key of names.sort()) {
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(key)) this.add('invalid_value', at('args', key));
          this.operand(value.args[key], at('args', key), depth + 1);
        }
        let rest = value.pattern;
        for (let open = rest.indexOf('{'); open >= 0; open = rest.indexOf('{')) {
          const close = rest.indexOf('}', open);
          if (close < 0) { this.add('invalid_value', at('pattern')); break; }
          if (!Object.hasOwn(value.args, rest.slice(open + 1, close))) this.add('invalid_reference', at('pattern'));
          rest = rest.slice(close + 1);
        }
        if (!value.pattern.trim()) this.add('invalid_value', at('pattern'));
        for (const key of Object.keys(value.formats ?? {}).sort()) {
          if (!Object.hasOwn(value.args, key)) { this.add('invalid_reference', at('formats', key)); continue; }
          // A date style draws a date or a date and time: text. A kind that is known and is not text cannot be one. Title case draws text too.
          const spec = value.formats![key];
          if ('duration' in spec) {
            // A duration draws a number of seconds (or minutes, for a compact one): text. `unit` only means something to `compact`.
            this.needs.add('duration-format');
            if (spec.duration.unit !== undefined && spec.duration.style !== 'compact') this.add('invalid_combination', at('formats', key, 'duration', 'unit'));
            const kind = operandKind(value.args[key]);
            if (kind !== undefined && kind !== 'number') this.add('binding_type', at('formats', key));
          } else if ('date' in spec || 'text' in spec) {
            // `title` is the pipeline's; `words` stands alone under its own id.
            this.needs.add('text' in spec && spec.text.case === 'words' ? 'text-case-words' : 'pipeline-operands');
            if ('date' in spec && flowExtrasDateStyles.includes(spec.date.style)) this.needs.add('flow-extras');
            const kind = operandKind(value.args[key]);
            if (kind !== undefined && kind !== 'string') this.add('binding_type', at('formats', key));
          } else if (spec.number.minimumFractionDigits !== undefined) {
            // A fixed count of fraction digits: it cannot exceed the most the number may have.
            this.needs.add('pipeline-operands');
            if (spec.number.minimumFractionDigits > spec.number.maximumFractionDigits) this.add('invalid_combination', at('formats', key, 'number', 'minimumFractionDigits'));
          }
        }
        break;
      }
      case 'raw-state':
        this.needs.add('raw-state');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.references.push({ sourceId: value.sourceId, path: ['state'], pointer, kind: undefined, entityOnly: 'raw' });
        break;
      case 'last-changed':
        this.needs.add('entity-time');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.references.push({ sourceId: value.sourceId, path: ['state'], pointer, kind: undefined, entityOnly: 'changed' });
        break;
      case 'list-count': case 'list-includes':
        this.needs.add('list-read');
        if (this.flow === true) this.add('invalid_combination', pointer);
        this.path(value.from.path, at('from', 'path'));
        this.references.push({ sourceId: value.from.sourceId, path: value.from.path, pointer, kind: 'string', entityOnly: 'list' });
        if (value.type === 'list-includes') {
          this.operand(value.value, at('value'), depth + 1);
          // Items are compared as scalars: a list or an object cannot be one.
          if (operandKind(value.value) === 'structure') this.add('binding_type', at('value'));
        }
        break;
      case 'count': {
        this.needs.add('count');
        // The tests read sources of the document, which a Data Flow does not have: its reads are its own. A form flow has them.
        if (this.flow === true) this.add('invalid_combination', pointer);
        if (!value.of.length || value.of.length > MAX_COUNT_ENTRIES) this.add('limit_exceeded', at('of'));
        const outer = this.conditionBudget;
        value.of.forEach((entry, index) => {
          // Each test has the condition budget a rule's case has.
          this.beginCondition('');
          this.predicate(entry.test, at('of', index, 'test'), depth + 1, 1);
          entry.viewer?.personEntityIds.forEach((person, slot) => {
            if (!PERSON_ENTITY_ID.test(person)) this.add('invalid_value', at('of', index, 'viewer', 'personEntityIds', slot));
          });
        });
        this.conditionBudget = outer;
        break;
      }
      case 'map':
        this.operand(value.of, at('of'), depth + 1);
        this.operand(value.otherwise, at('otherwise'), depth + 1);
        if (!value.cases.length || value.cases.length > 32) this.add('limit_exceeded', at('cases'));
        value.cases.forEach((entry, index) => this.operand(entry.then, at('cases', index, 'then'), depth + 1));
        break;
      case 'math': {
        const [low, high] = mathArity[value.op];
        if (value.op === 'truncate') this.needs.add('math-truncate');
        if (value.args.length < low || value.args.length > high) this.add('invalid_combination', at('args'));
        value.args.forEach((arg, index) => this.operand(arg, at('args', index), depth + 1));
        break;
      }
      case 'object': {
        const keys = Object.keys(value.fields);
        if (keys.length > 64) this.add('limit_exceeded', at('fields'));
        for (const key of keys.sort()) {
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key)) this.add('invalid_value', at('fields', key));
          this.operand(value.fields[key], at('fields', key), depth + 1);
        }
        break;
      }
      case 'list':
        if (value.items.length > 64) this.add('limit_exceeded', at('items'));
        value.items.forEach((item, index) => this.operand(item, at('items', index), depth + 1));
        break;
      case 'item':
        this.needs.add('pipeline-operands');
        if (this.flow === true || this.inLambda) { /* a Data Flow's own scope */ }
        else if (this.flow === 'form') this.add('invalid_combination', pointer);
        else if (this.scope === 'lenient') this.needs.add('repeat');
        else if (this.scope?.section) this.add('invalid_combination', pointer);
        else if (this.scope) {
          this.needs.add('repeat');
          if (this.scope.placeholder || !shapeAt(this.scope.shape, value.path)) this.add(this.scope.placeholder ? 'invalid_combination' : 'invalid_reference', this.scope.placeholder ? pointer : at('path'));
        } else this.add('invalid_combination', pointer);
        this.path(value.path, at('path'));
        break;
      case 'index':
        this.needs.add('repeat');
        if (this.flow === 'form' || (!this.flow && !this.scope && !this.inLambda) || this.scope && this.scope !== 'lenient' && this.scope.section) this.add('invalid_combination', pointer);
        break;
      case 'section':
        this.needs.add('repeat-collection');
        if (this.flow || this.scope !== 'lenient' && !this.scope?.section) this.add('invalid_combination', pointer);
        break;
      case 'param':
        this.needs.add('pipeline-operands');
        if (!this.flow) this.add('invalid_combination', pointer);
        break;
      case 'clock':
        this.needs.add('pipeline-operands');
        // The second clock is the page's own 1 Hz tick; a Data Flow runs once on the minute clock it is given, and a form flow
        // evaluates on its own changes, never on a tick.
        if (value.part === 'now-second') { this.needs.add('countdown'); if (this.flow) this.add('invalid_combination', pointer); }
        break;
      case 'date':
        this.needs.add('pipeline-operands');
        if (value.op === 'progress') this.needs.add('flow-extras');
        if (value.op === 'seconds-between') this.needs.add('countdown');
        this.operand(value.from, at('from'), depth + 1);
        this.operand(value.to, at('to'), depth + 1);
        break;
      case 'step':
        if (this.flow !== 'form') this.add('invalid_combination', pointer);
        break;
      case 'choose': {
        this.needs.add('rules');
        if (!value.cases.length || value.cases.length > MAX_RULE_CASES) this.add('limit_exceeded', at('cases'));
        value.cases.forEach((entry, index) => {
          this.beginCondition('');
          this.predicate(entry.when, at('cases', index, 'when'), depth + 1, 1);
          this.operand(entry.then, at('cases', index, 'then'), depth + 1);
        });
        this.operand(value.otherwise, at('otherwise'), depth + 1);
        // The branches of a rule give one kind: a mismatch is reported at the second branch that disagrees.
        const kinds = [...value.cases.map((entry, index) => [operandKind(entry.then), at('cases', index, 'then')] as const), [operandKind(value.otherwise), at('otherwise')] as const];
        const first = kinds.find(([kind]) => kind !== undefined);
        if (first) for (const [kind, where] of kinds) if (kind !== undefined && kind !== first[0]) { this.add('binding_type', where); break; }
        break;
      }
    }
  }
  private literal(value: unknown, pointer: string, depth: number): void {
    if (typeof value === 'string') { if (value.length > 2000) this.add('limit_exceeded', pointer); return; }
    if (typeof value === 'number') { if (!Number.isFinite(value)) this.add('invalid_value', pointer); return; }
    if (typeof value === 'boolean') return;
    if (value === null || value === undefined) { this.add('invalid_value', pointer); return; }
    const entries: [string, unknown][] = Array.isArray(value) ? value.map((item, index) => [String(index), item])
      : Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : 1);
    if (depth > 4 || entries.length > 64) { this.add('limit_exceeded', pointer); return; }
    for (const [key, item] of entries) this.literal(item, `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, depth + 1);
  }
  private path(path: string[], pointer: string, code: CompositionIssue['code'] = 'invalid_reference') {
    this.issues.push(...expressionPathIssues(path, pointer, code));
  }
  predicate(value: FormFlowPredicate, pointer: string, depth: number, conditionDepth = 1) {
    if (!this.enter(pointer, depth)) return;
    if (this.conditionBudget !== Number.POSITIVE_INFINITY && (conditionDepth > MAX_CONDITION_DEPTH || this.conditionBudget <= 0)) {
      this.add('limit_exceeded', pointer); return;
    }
    this.conditionBudget -= 1;
    switch (value.type) {
      case 'state':
        this.path(value.path, `${pointer}/path`);
        this.references.push({ sourceId: value.sourceId, path: value.path, pointer, kind: undefined });
        break;
      case 'numeric':
        if (value.above === undefined && value.below === undefined) { this.add('invalid_combination', pointer); return; }
        this.path(value.path, `${pointer}/path`);
        this.references.push({ sourceId: value.sourceId, path: value.path, pointer, kind: undefined });
        if (value.above) this.operand(value.above, `${pointer}/above`, depth + 1);
        if (value.below) this.operand(value.below, `${pointer}/below`, depth + 1);
        break;
      case 'viewer':
        if (value.isAdmin === undefined && value.userIds === undefined) this.add('invalid_combination', pointer);
        break;
      case 'viewer-person': break;
      case 'all': case 'any':
        value.of.forEach((part, index) => this.predicate(part, `${pointer}/of/${index}`, depth + 1, conditionDepth + 1));
        break;
      case 'not': this.predicate(value.of, `${pointer}/of`, depth + 1, conditionDepth + 1); break;
      case 'compare': {
        this.needs.add('conditions');
        this.operand(value.left, `${pointer}/left`, depth + 1);
        this.operand(value.right, `${pointer}/right`, depth + 1);
        const [a, b] = [operandKind(value.left), operandKind(value.right)];
        // `above` and `below` take numbers; `before` and `after` take date text.
        const want = value.op === 'above' || value.op === 'below' ? 'number' : value.op === 'before' || value.op === 'after' ? 'string' : undefined;
        if (want && ((a && a !== want) || (b && b !== want))) this.add('binding_type', `${pointer}/${a && a !== want ? 'left' : 'right'}`);
        else if (!want && a && b && a !== b && a !== 'structure' && b !== 'structure') this.add('binding_type', `${pointer}/right`);
        break;
      }
      case 'in':
        this.needs.add('conditions');
        this.operand(value.value, `${pointer}/value`, depth + 1);
        value.in.forEach((part, index) => this.operand(part, `${pointer}/in/${index}`, depth + 1));
        break;
      case 'exists': this.needs.add('conditions'); this.operand(value.value, `${pointer}/value`, depth + 1); break;
      case 'touched':
        this.needs.add('conditions');
        if (this.flow !== 'form') this.add('invalid_combination', pointer);
        break;
      case 'operation':
        this.needs.add('conditions');
        if (this.flow !== 'form' && this.flow !== 'action') this.add('invalid_combination', pointer);
        break;
    }
  }
  call(value: CallService, pointer: string) {
    this.start(MAX_CALL_NODES, pointer);
    if (value.data) this.operand(value.data, `${pointer}/data`, 1);
    const target = Object.entries(value.target ?? {}).sort(([a], [b]) => a < b ? -1 : 1);
    if (value.target && !target.length) this.add('invalid_value', `${pointer}/target`);
    for (const [key, operand] of target) {
      const at = `${pointer}/target/${key}`;
      if (!operand) continue;
      this.operand(operand, at, 1);
      if (operand.type === 'literal' && !isIdentifier(operand.value)) this.add('invalid_value', `${at}/value`);
      if (value.data && Object.hasOwn(value.data.fields, key)) this.add('invalid_combination', at);
    }
    value.optimistic?.forEach((entry, index) => {
      const at = `${pointer}/optimistic/${index}`;
      if ('revertMs' in entry && 'revertAfterSeconds' in entry) this.add('invalid_value', `${at}/revertAfterSeconds`);
      if ('target' in entry && entry.target.type === 'local-state' && ('revertMs' in entry || 'revertAfterSeconds' in entry) && !('revertMs' in entry && 'revertAfterSeconds' in entry)) this.add('invalid_combination', at);
      if ('sourceId' in entry) this.optimisticReferences.push({ sourceId: entry.sourceId, pointer: `${at}/sourceId` });
      else if (entry.target.type === 'local-state') {
        this.optimisticReferences.push({ sourceId: entry.target.stateId, pointer: `${at}/target/stateId`, target: 'local-state' });
        if ('value' in entry && 'type' in entry.value && ['literal', 'read', 'format', 'math', 'choose', 'control', 'viewer', 'object', 'list', 'map', 'count', 'list-includes', 'list-count', 'raw-state', 'last-changed', 'clock', 'date', 'index', 'item', 'param', 'step'].includes(entry.value.type)) this.operand(entry.value as FormFlowOperand, `${at}/value`, 1);
      } else if (entry.target.type === 'ha-entity') {
        this.optimisticReferences.push({ sourceId: entry.target.sourceId, pointer: `${at}/target/sourceId`, target: 'ha-entity', path: entry.target.path });
        if ('value' in entry) this.operand(entry.value as FormFlowOperand, `${at}/value`, 1);
      } else {
        this.optimisticReferences.push({ sourceId: entry.target.sourceId, pointer: `${at}/target/sourceId`, target: 'pipeline-item', field: entry.target.key.field });
        this.operand(entry.target.key.value, `${at}/target/key/value`, 1);
        if ('op' in entry && entry.op === 'patch') for (const [key, val] of Object.entries(entry.fields)) this.operand(val as FormFlowOperand, `${at}/fields/${key}`, 1);
        if ('op' in entry && entry.op === 'insert') this.operand(entry.item, `${at}/item`, 1);
      }
    });
    if (value.confirmation?.type === 'additional' && !value.confirmation.cancelLabel) this.add('invalid_value', `${pointer}/confirmation/cancelLabel`);
    if (value.confirmation?.type === 'additional' && value.confirmation.when) {
      this.needs.add('confirm-when');
      const at = `${pointer}/confirmation/when`;
      this.beginCondition(at);
      this.predicate(value.confirmation.when, at, 1);
    }
  }
};
// END GENERATED PLAIN CHECKER

/** The kind an operand gives when it can be told without typing (`undefined` when it cannot): used for the rule and comparison checks. */
export function operandKind(value: FormFlowOperand): 'string' | 'number' | 'boolean' | 'structure' | undefined {
  switch (value.type) {
    case 'text': return value.op === 'length' || value.op === 'contains' || value.op === 'starts-with' ? value.op === 'length' ? 'number' : 'boolean' : value.op === 'split' ? 'structure' : 'string';
    case 'collection': return value.op === 'some' || value.op === 'every' ? 'boolean' : value.op === 'join' ? 'string' : undefined;
    case 'calendar': return value.op === 'weekday' ? 'number' : 'string';
    case 'literal': return typeof value.value === 'string' ? 'string' : typeof value.value === 'number' ? 'number' : typeof value.value === 'boolean' ? 'boolean' : value.value === null ? undefined : 'structure';
    case 'read': return value.as === 'entity-id' ? 'string' : value.as === 'list' ? 'structure' : value.as;
    case 'viewer': return value.field === 'isAdmin' ? 'boolean' : 'string';
    case 'format': case 'clock': case 'raw-state': case 'last-changed': return 'string';
    case 'math': case 'date': case 'list-count': case 'count': case 'index': return 'number';
    case 'section': return value.field === 'key' ? undefined : 'number';
    case 'step': return value.part === 'id' ? 'string' : 'number';
    case 'list-includes': return 'boolean';
    case 'object': case 'list': return 'structure';
    case 'map': return operandKind(value.otherwise);
    case 'choose': return operandKind(value.otherwise);
    default: return undefined;
  }
}
  export function operandChildren(operand: Operand): Operand[] {
    switch (operand.type) {
      case 'format': return Object.values(operand.args);
      case 'map': return [operand.of, ...operand.cases.map(entry => entry.then), operand.otherwise];
      case 'math': return operand.args;
      case 'object': return Object.values(operand.fields);
      case 'list': return operand.items;
      case 'date': return [operand.from, operand.to];
      case 'choose': return [operand.otherwise, ...operand.cases.flatMap(entry => [entry.then, ...predicateOperands(entry.when)])];
      case 'list-includes': return [operand.value];
      case 'count': return operand.of.flatMap(entry => predicateOperands(entry.test));
      case 'text': case 'collection': case 'calendar': return Object.entries(operand).flatMap(([key, value]) => key === 'where' ? predicateOperands(value as Predicate) : key === 'lists' ? value as Operand[] : value && typeof value === 'object' && 'type' in value ? [value as Operand] : []);
      default: return [];
    }
  }
  function predicateOperands(predicate: Predicate): Operand[] {
    switch (predicate.type) {
      case 'all': case 'any': return predicate.of.flatMap(predicateOperands);
      case 'not': return predicateOperands(predicate.of);
      case 'compare': return [predicate.left, predicate.right];
      case 'in': return [predicate.value, ...predicate.in];
      case 'exists': return [predicate.value];
      case 'numeric': return [predicate.above, predicate.below].filter((value): value is Operand => value !== undefined);
      default: return [];
    }
  }
  export function operandDepth(operand: Operand): number { return 1 + Math.max(0, ...operandChildren(operand).map(operandDepth)); }
const isIdentifier = (value: unknown) => typeof value === 'string' ? value.length > 0
  : Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item.length > 0);

/** Checks one operand the way the app's parser does. `allowControl` is true only inside a control's own call. */
export function checkOperand(value: FormFlowOperand, pointer: string, allowControl = false, flow: boolean | 'form' | 'action' = false, scope?: ItemScope, observer?: BudgetAccountingObserver): ExpressionFacts {
  if (observer) return observedOperand(new Checker(allowControl, flow, scope), value, pointer, observer);
  const checker = new PlainChecker(allowControl, flow, scope);
  checker.start(MAX_EXPRESSION_NODES, pointer); checker.operand(value, pointer, 1); return checker;
}
function observedOperand(checker: Checker, value: FormFlowOperand, pointer: string, observer: BudgetAccountingObserver) {
  observing(checker, observer, () => { checker.start(MAX_EXPRESSION_NODES, pointer); checker.operand(value, pointer, 1); });
  return observedFacts(checker);
}
/** Checks one predicate. */
export function checkPredicate(value: FormFlowPredicate, pointer: string, flow: boolean | 'form' | 'action' = false, scope?: ItemScope, observer?: BudgetAccountingObserver): ExpressionFacts {
  if (observer) return observedPredicate(new Checker(false, flow, scope), value, pointer, flow, observer);
  const checker = new PlainChecker(false, flow, scope);
  checker.start(MAX_EXPRESSION_NODES, pointer); if (flow === true) checker.beginCondition(pointer); checker.predicate(value, pointer, 1); return checker;
}
function observedPredicate(checker: Checker, value: FormFlowPredicate, pointer: string, flow: boolean | 'form' | 'action', observer: BudgetAccountingObserver) {
  observing(checker, observer, () => { checker.start(MAX_EXPRESSION_NODES, pointer); if (flow === true) checker.beginCondition(pointer); checker.predicate(value, pointer, 1); });
  return observedFacts(checker);
}
/** Checks one `call-service` action. */
export function checkCallService(value: CallService, pointer: string, allowControl: boolean, scope?: ItemScope, controlStoppers?: readonly string[] | 'any', observer?: BudgetAccountingObserver, flow: boolean | 'form' | 'action' = false): ExpressionFacts {
  if (observer) return observedCall(new Checker(allowControl, flow, scope, controlStoppers), value, pointer, observer);
  const checker = new PlainChecker(allowControl, flow, scope, controlStoppers);
  checker.call(value, pointer); return checker;
}
function observedCall(checker: Checker, value: CallService, pointer: string, observer: BudgetAccountingObserver) {
  observing(checker, observer, () => { checker.call(value, pointer); });
  return observedFacts(checker);
}
function observedFacts(checker: Checker): ExpressionFacts {
  // Keep the existing facts prototype without putting conversions on the unobserved path.
  Object.setPrototypeOf(checker, PlainChecker.prototype);
  return checker;
}

// MARK: Schemas with the parser's checks attached

/** Attaches the parser port to a schema; its issues keep the app's code through `params.shCode`. */
function withChecks<T>(schema: z.ZodType<T>, run: (value: T, observer?: BudgetAccountingObserver) => ExpressionFacts) {
  return schema.check(z.check<T>(context => {
    // The structure is already wrong somewhere below; the parser port only judges values that are well formed.
    if (context.issues.length) return;
    const accounting = beginSchemaAccounting();
    for (const issue of run(context.value, accounting?.observer).issues) {
      const path = issue.pointer.split('/').slice(1).map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'));
      const found = { code: 'custom' as const, input: context.value, path, params: { shCode: issue.code }, message: issue.code };
      if (accounting) attachSchemaAccounting(found, accounting, path.length);
      context.issues.push(found);
    }
  }));
}
export const operandSchema = withChecks(operandBase, (value, observer) => checkOperand(value, '', true, false, 'lenient', observer));
export const predicateSchema = withChecks(predicateBase, (value, observer) => checkPredicate(value, '', false, 'lenient', observer));
export const callServiceSchema = withChecks(callServiceBase, (value, observer) => checkCallService(value, '', true, 'lenient', 'any', observer));
export const whenUnknownSchema = z.enum(whenUnknownPolicies);
/** `enabledWhen` (`sh.enabled-when@1`): a condition and what to do while it cannot be answered. Both are required: never an implicit look. */
export const enabledWhenSchema = object({ condition: predicateSchema, whenUnknown: z.enum(enabledUnknownPolicies) });
export type EnabledWhen = z.infer<typeof enabledWhenSchema>;
/** The two optional fields every node and tab carries. */
export const visibilityFields = { visibleWhen: predicateSchema.optional(), whenUnknown: whenUnknownSchema.optional() };
export type CallServiceAction = CallService;
