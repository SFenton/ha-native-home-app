import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import type { CompositionIssue } from './json';
import {
  checkOperand, checkPredicate, expressionPathIssues, formFlowDraftKeySchema, formFlowOperandBase, formFlowPredicateBase, operandKind, predicateSchema,
  type ExpressionFacts, type FormFlowOperand, type FormFlowPredicate,
} from './expression';
import { text } from './slots';
import { formFlowHttp } from './http-request';
import { HTTP_REQUEST_CAPABILITY } from './http-request';
import { checkStructuredRead, structuredReadSchema, type StructuredRead } from './structured-read';

const object = z.strictObject;
const id = identifierSchema;
const flowKey = formFlowDraftKeySchema;
const integer = (minimum: number, maximum: number) => z.number().int().superRefine((value, context) => {
  if (value < minimum || value > maximum) context.addIssue({
    code: 'custom', message: 'invalid_value', params: { shCode: 'invalid_value' },
  });
});
const numberRange = (minimum: number, maximum: number) => z.number().superRefine((value, context) => {
  if (!Number.isFinite(value) || value < minimum || value > maximum) context.addIssue({
    code: 'custom', message: 'invalid_value', params: { shCode: 'invalid_value' },
  });
});

export const FORM_FLOW_CAPABILITY = 'sh.form-flow@1';
export const FORM_CAMERA_CAPABILITY = 'sh.form-camera@1';
export const FORM_FLOW_FIELDS_CAPABILITY = 'sh.form-flow-fields@1';
export const FORM_ATTACHMENTS_CAPABILITY = 'sh.form-attachments@1';
export const FORM_FLOW_LIMITS = {
  draft: 32, steps: 8, operations: 16, data: 32, fields: 64, groups: 8, groupFields: 12,
  assigns: 16, then: 4, thenDepth: 4, instructions: 3, presets: 8, refresh: 8, ensure: 4,
  operationOperandNodes: 128, cameraFormats: 16, concurrent: 4, status: 4,
} as const;

const text80 = text(80);
const initialValueSchema = z.custom<FormFlowOperand | StructuredRead>().superRefine((value, context) => {
  const source = value !== null && typeof value === 'object' && 'type' in value && value.type === 'source';
  const parsed = source ? structuredReadSchema.safeParse(value) : formFlowOperandBase.safeParse(value);
  if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ ...issue });
});
const initialValueRepresentation = z.union([structuredReadSchema, formFlowOperandBase]);
initialValueSchema._zod.processJSONSchema = (context, _schema, parameters) =>
  initialValueRepresentation._zod.processJSONSchema?.(context, _schema, parameters);
if (initialValueSchema._zod.parent) initialValueSchema._zod.parent._zod.processJSONSchema = (context, _schema, parameters) =>
  initialValueRepresentation._zod.processJSONSchema?.(context, _schema, parameters);
const resultRef = object({ operation: id, path: z.array(text(160)).min(1).max(8) });
export type ResultRef = z.infer<typeof resultRef>;

const rowDraft = object({
  key: flowKey, kind: z.enum(['text', 'number', 'boolean', 'date', 'time', 'choice', 'weekdays']),
  initial: formFlowOperandBase.optional(), maxLength: integer(1, 2000).optional(),
  bounds: object({ min: z.number(), max: z.number(), step: numberRange(Number.MIN_VALUE, Number.POSITIVE_INFINITY).optional() }).optional(),
  options: z.array(object({ value: id, label: text80 })).min(1).max(24).optional(), minItems: integer(0, 7).optional(),
});
export const draftKeySchema = object({
  key: flowKey,
  kind: z.enum(['text', 'number', 'boolean', 'date', 'time', 'choice', 'string-list', 'weekdays', 'records']),
  initial: formFlowOperandBase.optional(),
  maxLength: integer(1, 2000).optional(),
  bounds: object({ min: z.number(), max: z.number(), step: numberRange(Number.MIN_VALUE, Number.POSITIVE_INFINITY).optional() }).optional(),
  options: z.array(object({ value: id, label: text80 })).min(1).max(24).optional(),
  optionsFrom: object({ from: z.union([object({ type: z.literal('records'), providerId: id }), structuredReadSchema]),
    valuePath: z.array(text(160)).min(1).max(8).optional(), labelPath: z.array(text(160)).min(1).max(8).optional(),
    labels: z.enum(['as-is', 'title-case']).optional(), loadingText: text80, emptyText: text80, errorText: text80 }).optional(),
  maxItems: integer(1, 64).optional(), minItems: integer(0, 64).optional(), itemMaxLength: integer(1, 500).optional(),
  fields: z.array(rowDraft).min(1).max(8).optional(),
}).superRefine((draft, context) => {
  const issue = (path: string, code: 'missing_required' | 'invalid_combination' | 'invalid_value') => context.addIssue({
    code: 'custom', path: [path], message: code, params: { shCode: code },
  });
  if (draft.kind === 'choice' && draft.options === undefined && draft.optionsFrom === undefined) issue('options', 'missing_required');
  if (draft.kind !== 'choice' && draft.options !== undefined) issue('options', 'invalid_combination');
  if (draft.kind !== 'choice' && draft.optionsFrom !== undefined) issue('optionsFrom', 'invalid_combination');
  if (draft.optionsFrom?.from.type === 'records' && !draft.optionsFrom.valuePath) context.addIssue({ code: 'custom', path: ['optionsFrom', 'valuePath'], message: 'missing_required', params: { shCode: 'missing_required' } });
  if (draft.optionsFrom?.labelPath && draft.optionsFrom.labels) context.addIssue({ code: 'custom', path: ['optionsFrom', 'labels'], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
  if (draft.kind === 'records' && draft.maxItems === undefined) issue('maxItems', 'missing_required');
  if (draft.kind === 'records' && draft.fields === undefined) issue('fields', 'missing_required');
  if (draft.kind !== 'records' && draft.fields !== undefined) issue('fields', 'invalid_combination');
  if (draft.kind === 'records' && (draft.maxItems ?? 0) > 50) issue('maxItems', 'invalid_value');
  if (draft.kind === 'weekdays' && (draft.minItems ?? 0) > 7) issue('minItems', 'invalid_value');
  if (draft.minItems !== undefined && !['string-list', 'weekdays', 'records'].includes(draft.kind)) issue('minItems', 'invalid_combination');
  if (draft.maxItems !== undefined && !['string-list', 'records'].includes(draft.kind)) issue('maxItems', 'invalid_combination');
  if (draft.itemMaxLength !== undefined && draft.kind !== 'string-list') issue('itemMaxLength', 'invalid_combination');
  if (draft.minItems !== undefined && draft.maxItems !== undefined && draft.minItems > draft.maxItems) issue('minItems', 'invalid_value');
  if (draft.kind !== 'text' && draft.maxLength !== undefined) issue('maxLength', 'invalid_combination');
  if (draft.kind !== 'number' && draft.bounds !== undefined) issue('bounds', 'invalid_combination');
  if (draft.bounds && draft.bounds.min > draft.bounds.max) issue('bounds', 'invalid_value');
});
export type FormFlowDraftKey = z.infer<typeof draftKeySchema>;

const setValueSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('clear') }),
  object({ type: z.literal('operand'), value: formFlowOperandBase }),
  object({ type: z.literal('today'), add: z.union([
    object({ days: integer(-3650, 3650) }),
    object({ months: integer(-120, 120) }),
  ]).optional() }),
]);

export const flowActionSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('set'), key: flowKey, value: setValueSchema }),
  object({ type: z.literal('run'), operation: id }),
  object({ type: z.literal('cancel'), operation: id }),
  object({ type: z.literal('next') }),
  object({ type: z.literal('goto'), step: id }),
  object({ type: z.literal('back') }),
  object({ type: z.literal('submit') }),
]);
export type FormFlowAction = z.infer<typeof flowActionSchema>;

const actionList = z.array(flowActionSchema).min(1).max(6);
const dataShape = object({ key: text(64), value: formFlowOperandBase.optional(), draft: flowKey.optional(), as: z.enum(['json', 'csv']).optional(), pluck: flowKey.optional(), uploads: id.optional(), path: z.array(text(160)).min(1).max(8).optional(), when: formFlowPredicateBase.optional() });
export const dataEntrySchema = z.union([
  object({ pick: z.array(text(64)).min(1).max(16), from: resultRef }),
  dataShape.superRefine((entry, context) => {
    const count = [entry.value, entry.draft, entry.uploads].filter(value => value !== undefined).length;
    if (count !== 1) context.addIssue({ code: 'custom', path: ['key'], message: count ? 'invalid_combination' : 'missing_required', params: { shCode: count ? 'invalid_combination' : 'missing_required' } });
    if (entry.draft === undefined && (entry.as !== undefined || entry.pluck !== undefined)) context.addIssue({ code: 'custom', path: [entry.as !== undefined ? 'as' : 'pluck'], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
    if (entry.uploads === undefined && entry.path !== undefined) context.addIssue({ code: 'custom', path: ['path'], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
  }),
]);
export type FormFlowDataEntry = z.infer<typeof dataEntrySchema>;

export const operationSchema = object({
  id,
  kind: z.enum(['response', 'fire']),
  service: z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/).optional(),
  http: formFlowHttp.optional(),
  target: formFlowOperandBase.optional(),
  data: z.array(dataEntrySchema).max(FORM_FLOW_LIMITS.data),
  timeoutSeconds: integer(1, 60),
  mode: z.enum(['blocking', 'background']),
  busyText: formFlowOperandBase.optional(),
  when: formFlowPredicateBase.optional(),
  reuse: z.literal('same-input').optional(),
  idempotencyKey: id.optional(),
  failWhen: formFlowPredicateBase.optional(),
  failureText: formFlowOperandBase,
  blocksSubmit: z.boolean().optional(),
  assign: z.array(object({
    key: flowKey, value: formFlowOperandBase, policy: z.enum(['always', 'untouched']), when: formFlowPredicateBase.optional(),
  })).max(FORM_FLOW_LIMITS.assigns).optional(),
  then: z.array(id).max(FORM_FLOW_LIMITS.then).optional(),
  status: z.array(object({
    when: formFlowPredicateBase.optional(), text: formFlowOperandBase, severity: z.enum(['info', 'warning', 'error']),
  })).min(1).max(FORM_FLOW_LIMITS.status).optional(),
  exitWhileBusy: z.enum(['cancel', 'confirm']).optional(),
}).superRefine((operation, context) => {
  const issue = (path: string) => context.addIssue({ code: 'custom', path: [path], message: 'invalid_combination', params: { shCode: 'invalid_combination' } });
  if ((operation.service !== undefined) === (operation.http !== undefined)) issue(operation.service === undefined ? 'service' : 'http');
  if (operation.http && operation.target !== undefined) issue('target');
  if (operation.http?.body !== undefined && operation.http.upload) issue('body');
  if (operation.http && operation.timeoutSeconds > 30) issue('timeoutSeconds');
});
export type FormFlowOperation = z.infer<typeof operationSchema>;

/** Reads a value from the feed into the field's key. `formats` are the reader platform's own identifiers, passed through. */
const detectCameraSchema = object({
  type: z.literal('detect'),
  formats: z.array(text80).min(1).max(FORM_FLOW_LIMITS.cameraFormats),
  cooldownMs: integer(250, 5000),
  activityText: text80.optional(),
  armedWhen: formFlowPredicateBase.optional(),
  onValue: z.array(flowActionSchema).max(6),
});
/** Takes one photo for an operation; it never binds a key. */
const photoCameraSchema = object({
  type: z.literal('photo'),
  maxSide: integer(640, 2048),
  quality: numberRange(0.3, 0.95),
  shutterLabel: text(40),
  onCapture: z.array(flowActionSchema).min(1).max(6),
});
const cameraSchema = z.discriminatedUnion('type', [detectCameraSchema, photoCameraSchema]);
const rowControl = z.enum(['text', 'multiline', 'number', 'toggle', 'choice', 'segmented', 'date', 'time', 'percent', 'weekday-select']);

export const flowFieldSchema = object({
  id: id.optional(),
  key: flowKey.optional(),
  label: text80,
  control: z.enum(['text', 'multiline', 'number', 'toggle', 'choice', 'date', 'time', 'percent', 'segmented',
    'date-presets', 'button', 'note', 'camera', 'string-list', 'weekday-select', 'repeating-group', 'attachments']),
  placeholder: text80.optional(),
  required: z.boolean().optional(),
  visibleWhen: formFlowPredicateBase.optional(),
  enabledWhen: formFlowPredicateBase.optional(),
  value: formFlowOperandBase.optional(),
  presets: z.array(object({ label: text(40), add: z.union([
    object({ days: integer(0, 3650) }),
    object({ months: integer(1, 120) }),
  ]) })).min(1).max(FORM_FLOW_LIMITS.presets).optional(),
  also: z.array(flowActionSchema).max(2).optional(),
  do: actionList.optional(),
  role: z.enum(['default', 'destructive']).optional(),
  camera: cameraSchema.optional(),
  list: object({ addLabel: text(40), placeholder: text80.optional(), emptyText: text80.optional() }).optional(),
  repeat: object({ itemTitle: text80, addLabel: text(40), removeLabel: text(40), emptyText: text80.optional(), reorder: z.boolean().optional(),
    fields: z.array(object({ key: flowKey, label: text80, control: rowControl, placeholder: text80.optional(), required: z.boolean().optional(), visibleWhen: predicateSchema.optional(), enabledWhen: predicateSchema.optional() })).min(1).max(8) }).optional(),
  attachments: object({ sources: z.array(z.enum(['photos', 'files'])).min(1).max(2), accept: z.array(z.string().regex(/^[a-z0-9!#$&^_.+-]+\/(?:[a-z0-9!#$&^_.+-]+|\*)$/)).min(1).max(16), maxFiles: integer(1, 10), maxFileBytes: integer(1, 15_728_640), addLabel: text(40), operation: id }).optional(),
});
export type FormFlowField = z.infer<typeof flowFieldSchema>;
export type FormFlowCamera = z.infer<typeof cameraSchema>;

const stepActionSchema = object({ label: formFlowOperandBase, do: actionList, enabledWhen: formFlowPredicateBase.optional() });
const groupSchema = object({
  id, title: formFlowOperandBase.optional(), footer: formFlowOperandBase.optional(), visibleWhen: formFlowPredicateBase.optional(),
  fields: z.array(flowFieldSchema).min(1).max(FORM_FLOW_LIMITS.groupFields),
});
export const stepSchema = object({
  id,
  title: text80.optional(),
  instructions: z.array(formFlowOperandBase).max(FORM_FLOW_LIMITS.instructions).optional(),
  groups: z.array(groupSchema).min(1).max(FORM_FLOW_LIMITS.groups),
  primary: stepActionSchema,
  secondary: stepActionSchema.optional(),
  onEnter: z.array(flowActionSchema).max(4).optional(),
});
export type FormFlowStep = z.infer<typeof stepSchema>;

export const submitSchema = object({
  operation: id,
  ensure: z.array(id).max(FORM_FLOW_LIMITS.ensure).optional(),
  requires: formFlowPredicateBase.optional(),
  requiresText: formFlowOperandBase.optional(),
  done: object({ mode: z.enum(['confirm', 'dismiss']), title: formFlowOperandBase, message: formFlowOperandBase.optional() }),
  refresh: z.array(z.union([object({ providerId: id }), object({ sourceId: id })])).max(FORM_FLOW_LIMITS.refresh).optional(),
}).superRefine((submit, context) => {
  if (submit.requires !== undefined && submit.requiresText === undefined) context.addIssue({
    code: 'custom', path: ['requiresText'], message: 'missing_required', params: { shCode: 'missing_required' },
  });
});
export const exitSchema = object({
  whileBusy: z.enum(['cancel', 'confirm']),
  confirm: object({ title: text80, message: text(300), confirmLabel: text(40) }).optional(),
  withChanges: z.enum(['discard', 'confirm']).optional(),
}).superRefine((policy, context) => {
  if (policy.whileBusy === 'confirm' && policy.confirm === undefined) context.addIssue({
    code: 'custom', path: ['confirm'], message: 'missing_required', params: { shCode: 'missing_required' },
  });
});

export const formFlowSchema = object({
  title: text80.optional(),
  subtitle: formFlowOperandBase.optional(),
  draft: z.array(draftKeySchema).min(1).max(FORM_FLOW_LIMITS.draft),
  initialValues: z.record(flowKey, initialValueSchema).refine(value => Object.keys(value).length > 0 && Object.keys(value).length <= 32).optional(),
  steps: z.array(stepSchema).min(1).max(FORM_FLOW_LIMITS.steps),
  operations: z.array(operationSchema).max(FORM_FLOW_LIMITS.operations).optional(),
  submit: submitSchema,
  exit: exitSchema.optional(),
  unavailableText: text(200).optional(),
});
export type FormFlow = z.infer<typeof formFlowSchema>;

export interface FormFlowCheckOptions {
  capability?(id: string): void;
  sourceIds?: ReadonlySet<string>;
  refreshSourceIds?: ReadonlySet<string>;
  providerIds?: ReadonlySet<string>;
  providerReference?(id: string, pointer: string): void;
  recordsReference?(id: string, pointer: string): void;
  sourceReference?(id: string, pointer: string): void;
  sources?: ReadonlyMap<string, unknown>;
  expression?(facts: ExpressionFacts): void;
  accountingObserver?: Parameters<typeof checkOperand>[5];
}

const at = (base: string, ...parts: (string | number)[]) => parts.reduce<string>((path, part) =>
  `${path}/${String(part).replace(/~/g, '~0').replace(/\//g, '~1')}`, base);

function walkOperand(value: FormFlowOperand, pointer: string, visit: (value: FormFlowOperand, pointer: string) => void,
  visitPredicate: (value: FormFlowPredicate, pointer: string) => void = () => {}): void {
  visit(value, pointer);
  switch (value.type) {
    case 'format': Object.keys(value.args).sort().forEach(key => walkOperand(value.args[key], at(pointer, 'args', key), visit, visitPredicate)); break;
    case 'list-includes': walkOperand(value.value, at(pointer, 'value'), visit, visitPredicate); break;
    case 'count': value.of.forEach((entry, index) => walkPredicate(entry.test, at(pointer, 'of', index, 'test'), visitPredicate, visit)); break;
    case 'map':
      walkOperand(value.of, at(pointer, 'of'), visit, visitPredicate); walkOperand(value.otherwise, at(pointer, 'otherwise'), visit, visitPredicate);
      value.cases.forEach((entry, index) => walkOperand(entry.then, at(pointer, 'cases', index, 'then'), visit, visitPredicate)); break;
    case 'math': value.args.forEach((arg, index) => walkOperand(arg, at(pointer, 'args', index), visit, visitPredicate)); break;
    case 'object': Object.keys(value.fields).sort().forEach(key => walkOperand(value.fields[key], at(pointer, 'fields', key), visit, visitPredicate)); break;
    case 'list': value.items.forEach((item, index) => walkOperand(item, at(pointer, 'items', index), visit, visitPredicate)); break;
    case 'date': walkOperand(value.from, at(pointer, 'from'), visit, visitPredicate); walkOperand(value.to, at(pointer, 'to'), visit, visitPredicate); break;
    case 'choose':
      value.cases.forEach((entry, index) => {
        walkPredicate(entry.when, at(pointer, 'cases', index, 'when'), visitPredicate, visit);
        walkOperand(entry.then, at(pointer, 'cases', index, 'then'), visit, visitPredicate);
      });
      walkOperand(value.otherwise, at(pointer, 'otherwise'), visit, visitPredicate); break;
  }
}
function walkPredicate(value: FormFlowPredicate, pointer: string, visit: (value: FormFlowPredicate, pointer: string) => void,
  visitOperand: (value: FormFlowOperand, pointer: string) => void): void {
  visit(value, pointer);
  switch (value.type) {
    case 'numeric':
      if (value.above) walkOperand(value.above, at(pointer, 'above'), visitOperand, visit);
      if (value.below) walkOperand(value.below, at(pointer, 'below'), visitOperand, visit); break;
    case 'all': case 'any': value.of.forEach((part, index) => walkPredicate(part, at(pointer, 'of', index), visit, visitOperand)); break;
    case 'not': walkPredicate(value.of, at(pointer, 'of'), visit, visitOperand); break;
    case 'compare': walkOperand(value.left, at(pointer, 'left'), visitOperand, visit); walkOperand(value.right, at(pointer, 'right'), visitOperand, visit); break;
    case 'in': walkOperand(value.value, at(pointer, 'value'), visitOperand, visit); value.in.forEach((part, index) => walkOperand(part, at(pointer, 'in', index), visitOperand, visit)); break;
    case 'exists': walkOperand(value.value, at(pointer, 'value'), visitOperand, visit); break;
  }
}

const operandNodeCount = (value: FormFlowOperand) => {
  let count = 0;
  walkOperand(value, '', () => { count += 1; }, () => { count += 1; });
  return count;
};
const predicateNodeCount = (value: FormFlowPredicate) => {
  let count = 0;
  walkPredicate(value, '', () => { count += 1; }, () => { count += 1; });
  return count;
};

/** The flow's own semantic checks; shape and expression budgets are checked by the shared schemas and parser. */
export function checkFormFlow(flow: FormFlow, pointer: string, issues: CompositionIssue[], options: FormFlowCheckOptions = {}): ExpressionFacts[] {
  const add = (code: CompositionIssue['code'], path: string) => issues.push({ code, pointer: path });
  const drafts = new Map(flow.draft.map((entry, index) => [entry.key, { entry, index }]));
  const steps = new Map(flow.steps.map((entry, index) => [entry.id, { entry, index }]));
  const operations = flow.operations ?? [];
  const ops = new Map(operations.map((entry, index) => [entry.id, { entry, index }]));
  const facts: ExpressionFacts[] = [];
  const captureOps = new Set<string>();
  for (const step of flow.steps) for (const group of step.groups) for (const field of group.fields)
    if (field.camera?.type === 'photo') field.camera.onCapture.forEach(action => { if (action.type === 'run') captureOps.add(action.operation); });
  for (const step of flow.steps) for (const group of step.groups) for (const field of group.fields)
    if (field.attachments) captureOps.add(field.attachments.operation);
  for (const id of captureOps) for (const next of ops.get(id)?.entry.then ?? []) captureOps.add(next);

  const inspectPredicate = (predicate: FormFlowPredicate, found: string, initial = false) => {
    if (predicate.type === 'touched') {
      const validKey = formFlowDraftKeySchema.safeParse(predicate.key).success;
      if (!validKey) add('invalid_value', at(found, 'key'));
      if (initial) add('invalid_combination', found);
      if (validKey && !drafts.has(predicate.key)) add('invalid_reference', at(found, 'key'));
    }
    if (predicate.type === 'operation') {
      if (initial) add('invalid_combination', found);
      if (!ops.has(predicate.id)) add('invalid_reference', at(found, 'id'));
    }
  };
  const inspectOperand = (value: FormFlowOperand, path: string, scope: 'flow' | 'initial' | 'capture' = 'flow') => {
    walkOperand(value, path, (operand, found) => {
      if (operand.type !== 'read') {
        if (scope === 'initial' && operand.type === 'step') add('invalid_combination', found);
        return;
      }
      if (operand.from.type === 'draft') {
        const validKey = formFlowDraftKeySchema.safeParse(operand.from.key).success;
        if (!validKey) add('invalid_value', at(found, 'from', 'key'));
        if (scope === 'initial') add('invalid_combination', found);
        const draft = drafts.get(operand.from.key);
        if (validKey && !draft) add('invalid_reference', at(found, 'from', 'key'));
        else if (draft && operandKind(operand) && operandKind(operand) !== (draft.entry.kind === 'boolean' ? 'boolean' : draft.entry.kind === 'number' ? 'number' : 'string'))
          add('binding_type', at(found, 'as'));
      } else if (operand.from.type === 'result') {
        if (scope === 'initial') add('invalid_combination', found);
        if (!ops.has(operand.from.operation)) add('invalid_reference', at(found, 'from', 'operation'));
      } else if (operand.from.type === 'input' && scope !== 'capture') add('invalid_combination', at(found, 'from'));
    }, (predicate, found) => inspectPredicate(predicate, found, scope === 'initial'));
  };
  const checkOperandAt = (value: FormFlowOperand, path: string, scope: 'flow' | 'initial' | 'capture' = 'flow') => {
    const parsed = checkOperand(value, path, false, 'form', undefined, options.accountingObserver);
    issues.push(...parsed.issues); facts.push(parsed); options.expression?.(parsed);
    inspectOperand(value, path, scope);
  };
  const inspectPredicateAt = (value: FormFlowPredicate, path: string, scope: 'flow' | 'capture' = 'flow') => {
    walkPredicate(value, path, (predicate, found) => inspectPredicate(predicate, found),
      (operand, found) => inspectOperand(operand, found, scope));
  };
  const checkPredicateAt = (value: FormFlowPredicate, path: string, scope: 'flow' | 'capture' = 'flow') => {
    const parsed = checkPredicate(value, path, 'form', undefined, options.accountingObserver);
    issues.push(...parsed.issues); facts.push(parsed); options.expression?.(parsed);
    inspectPredicateAt(value, path, scope);
  };
  const checkAction = (action: FormFlowAction, path: string) => {
    if (action.type === 'set') {
      if (!drafts.has(action.key)) add('invalid_reference', at(path, 'key'));
      if (action.value.type === 'operand') checkOperandAt(action.value.value, at(path, 'value', 'value'));
    }
    if ((action.type === 'run' || action.type === 'cancel') && !ops.has(action.operation)) add('invalid_reference', at(path, 'operation'));
    if (action.type === 'goto' && !steps.has(action.step)) add('invalid_reference', at(path, 'step'));
  };
  const checkActions = (actions: readonly FormFlowAction[], path: string) => actions.forEach((action, index) => checkAction(action, at(path, index)));

  const duplicate = <T>(values: readonly T[], path: (index: number) => string, key: (value: T) => string) => {
    const seen = new Set<string>(); values.forEach((value, index) => {
      const name = key(value); if (seen.has(name)) add('duplicate_id', path(index)); else seen.add(name);
    });
  };
  duplicate(flow.draft, index => at(pointer, 'draft', index, 'key'), value => value.key);
  duplicate(flow.steps, index => at(pointer, 'steps', index, 'id'), value => value.id);
  duplicate(operations, index => at(pointer, 'operations', index, 'id'), value => value.id);
  if (flow.exit?.confirm === undefined && operations.some(operation => operation.mode === 'blocking'
    && (operation.exitWhileBusy ?? flow.exit?.whileBusy) === 'confirm'))
    add('missing_required', at(pointer, 'exit', 'confirm'));

  flow.draft.forEach((draft, index) => { if (draft.initial) checkOperandAt(draft.initial, at(pointer, 'draft', index, 'initial'), 'initial'); });
  Object.entries(flow.initialValues ?? {}).forEach(([key, value]) => {
    const path = at(pointer, 'initialValues', key);
    if (!drafts.has(key)) add('invalid_reference', path);
    if (value.type === 'source') { if (options.sources) checkStructuredRead(value, path, options.sources, issues, options.sourceReference); }
    else checkOperandAt(value, path, 'initial');
  });
  flow.draft.forEach((draft, index) => {
    if (draft.optionsFrom?.from.type === 'source' && options.sources) checkStructuredRead(draft.optionsFrom.from, at(pointer, 'draft', index, 'optionsFrom', 'from'), options.sources, issues, options.sourceReference);
    if (draft.optionsFrom?.from.type === 'records') options.recordsReference?.(draft.optionsFrom.from.providerId, at(pointer, 'draft', index, 'optionsFrom', 'from', 'providerId'));
    if (draft.fields && new Set(draft.fields.map(field => field.key)).size !== draft.fields.length) add('duplicate_id', at(pointer, 'draft', index, 'fields'));
  });
  if (flow.draft.reduce((total, draft) => total + (draft.kind === 'records' ? (draft.maxItems ?? 0) * (draft.fields?.length ?? 0) : 0), 0) > 400) add('limit_exceeded', at(pointer, 'draft'));
  if (flow.subtitle) checkOperandAt(flow.subtitle, at(pointer, 'subtitle'));

  operations.forEach((operation, index) => {
    const base = at(pointer, 'operations', index);
    if (operation.http) options.capability?.(HTTP_REQUEST_CAPABILITY);
    if (operation.http?.upload && !captureOps.has(operation.id)) add('invalid_combination', at(base, 'http', 'upload'));
    if (operation.http?.upload) operation.data.forEach((entry, offset) => {
      if ('value' in entry && entry.value) walkOperand(entry.value, '', operand => { if (operand.type === 'read' && operand.from.type === 'input') add('invalid_combination', at(base, 'data', offset, 'value')); });
    });
    if (operation.http?.body) checkOperandAt(operation.http.body, at(base, 'http', 'body'), captureOps.has(operation.id) ? 'capture' : 'flow');
    if (operation.target) checkOperandAt(operation.target, at(base, 'target'));
    if (operation.busyText) checkOperandAt(operation.busyText, at(base, 'busyText'));
    if (operation.when) checkPredicateAt(operation.when, at(base, 'when'));
    if (operation.failWhen) checkPredicateAt(operation.failWhen, at(base, 'failWhen'));
    checkOperandAt(operation.failureText, at(base, 'failureText'));
    operation.data.forEach((entry, offset) => {
      const path = at(base, 'data', offset);
      if ('key' in entry) {
        const scope = captureOps.has(operation.id) ? 'capture' : 'flow';
        if (entry.when) checkPredicateAt(entry.when, at(path, 'when'), scope);
        if (entry.value !== undefined) checkOperandAt(entry.value, at(path, 'value'), scope);
        if (entry.draft !== undefined && !drafts.has(entry.draft)) add('invalid_reference', at(path, 'draft'));
        if (entry.pluck !== undefined && (drafts.get(entry.draft ?? '')?.entry.kind !== 'records' || !drafts.get(entry.draft ?? '')?.entry.fields?.some(field => field.key === entry.pluck))) add('invalid_reference', at(path, 'pluck'));
        if (entry.as === 'csv' && !['string-list', 'weekdays'].includes(drafts.get(entry.draft ?? '')?.entry.kind ?? '')) add('invalid_combination', at(path, 'as'));
        if (entry.uploads !== undefined && operation.id !== flow.submit.operation) add('invalid_combination', at(path, 'uploads'));
        if (entry.uploads !== undefined && !flow.steps.some(step => step.groups.some(group => group.fields.some(field => field.control === 'attachments' && field.id === entry.uploads)))) add('invalid_reference', at(path, 'uploads'));
      } else {
        if (!ops.has(entry.from.operation)) add('invalid_reference', at(path, 'from', 'operation'));
        issues.push(...expressionPathIssues(entry.from.path, at(path, 'from', 'path'), 'invalid_value'));
      }
    });
    if (operation.assign !== undefined && operation.kind === 'fire') add('invalid_combination', at(base, 'assign'));
    operation.assign?.forEach((assignment, offset) => {
      const path = at(base, 'assign', offset);
      if (!drafts.has(assignment.key)) add('invalid_reference', at(path, 'key'));
      if (assignment.when) checkPredicateAt(assignment.when, at(path, 'when'));
      checkOperandAt(assignment.value, at(path, 'value'));
    });
    operation.then?.forEach((next, offset) => { if (!ops.has(next)) add('invalid_reference', at(base, 'then', offset)); });
    operation.status?.forEach((entry, offset) => {
      if (entry.when) checkPredicateAt(entry.when, at(base, 'status', offset, 'when'));
      checkOperandAt(entry.text, at(base, 'status', offset, 'text'));
    });
    if (operation.exitWhileBusy !== undefined && operation.mode !== 'blocking') add('invalid_combination', at(base, 'exitWhileBusy'));
    if (operation.idempotencyKey && operation.data.some(entry => 'key' in entry ? entry.key === operation.idempotencyKey : entry.pick.includes(operation.idempotencyKey!)))
      add('invalid_combination', at(base, 'idempotencyKey'));
    const operandRoots = [operation.target, ...operation.data.flatMap(entry => 'value' in entry ? [entry.value] : [])]
      .filter((value): value is FormFlowOperand => value !== undefined);
    const predicateRoots = [operation.when, operation.failWhen,
      ...operation.data.flatMap(entry => 'value' in entry ? [entry.when] : [])]
      .filter((value): value is FormFlowPredicate => value !== undefined);
    const nodeCount = operandRoots.reduce((total, root) => total + operandNodeCount(root), 0)
      + predicateRoots.reduce((total, root) => total + predicateNodeCount(root), 0);
    if (nodeCount > FORM_FLOW_LIMITS.operationOperandNodes)
      add('limit_exceeded', base);
  });

  const reachable = new Map<number, number[]>();
  const submitSteps = new Set<number>();
  const terminalActions = new Map<number, FormFlowAction[]>();
  flow.steps.forEach((step, stepIndex) => {
    const base = at(pointer, 'steps', stepIndex);
    step.instructions?.forEach((instruction, index) => checkOperandAt(instruction, at(base, 'instructions', index)));
    const terminals: FormFlowAction[] = [];
    const checkNavigation = (actions: readonly FormFlowAction[], path: string) => {
      actions.forEach((action, index) => {
        if (action.type === 'next' && stepIndex === flow.steps.length - 1) add('invalid_reference', at(path, index));
        if (action.type === 'submit') submitSteps.add(stepIndex);
        if (action.type === 'next' || action.type === 'goto' || action.type === 'submit') terminals.push(action);
      });
    };
    const checkActionList = (actions: readonly FormFlowAction[], path: string) => {
      checkActions(actions, path);
      checkNavigation(actions, path);
    };
    const checkStepActions = (actions: readonly FormFlowAction[], path: string) => {
      checkActionList(actions, path);
      const found = actions.map((action, index) => ({ action, index })).filter(item => ['next', 'goto', 'submit'].includes(item.action.type));
      if (found.length === 0) add('invalid_value', path);
      else if (found.length > 1 || found[0].index !== actions.length - 1) add('invalid_value', at(path, found[1]?.index ?? found[0].index));
    };
    checkStepActions(step.primary.do, at(base, 'primary', 'do'));
    if (step.primary.enabledWhen) checkPredicateAt(step.primary.enabledWhen, at(base, 'primary', 'enabledWhen'));
    checkOperandAt(step.primary.label, at(base, 'primary', 'label'));
    if (step.secondary) {
      checkStepActions(step.secondary.do, at(base, 'secondary', 'do'));
      if (step.secondary.enabledWhen) checkPredicateAt(step.secondary.enabledWhen, at(base, 'secondary', 'enabledWhen'));
      checkOperandAt(step.secondary.label, at(base, 'secondary', 'label'));
    }
    terminalActions.set(stepIndex, terminals);
    checkActionList(step.onEnter ?? [], at(base, 'onEnter'));
    const seenFieldIds = new Set<string>();
    step.groups.forEach((group, groupIndex) => {
      const groupPath = at(base, 'groups', groupIndex);
      if (group.title) checkOperandAt(group.title, at(groupPath, 'title'));
      if (group.footer) checkOperandAt(group.footer, at(groupPath, 'footer'));
      if (group.visibleWhen) checkPredicateAt(group.visibleWhen, at(groupPath, 'visibleWhen'));
      group.fields.forEach((field, fieldIndex) => {
        const identity = field.id ?? field.key;
        if (identity === undefined) return;
        if (seenFieldIds.has(identity)) add('duplicate_id', at(groupPath, 'fields', fieldIndex, 'id'));
        else seenFieldIds.add(identity);
      });
      group.fields.forEach((field, fieldIndex) => {
        const fieldPath = at(groupPath, 'fields', fieldIndex);
        if ((field.id === undefined && field.key === undefined) || ((field.id ?? field.key) === '')) add('missing_required', at(fieldPath, 'id'));
        if (field.visibleWhen) checkPredicateAt(field.visibleWhen, at(fieldPath, 'visibleWhen'));
        if (field.enabledWhen) checkPredicateAt(field.enabledWhen, at(fieldPath, 'enabledWhen'));
        if (field.value) checkOperandAt(field.value, at(fieldPath, 'value'));
        if (field.camera?.type === 'detect') {
          if (field.camera.armedWhen) checkPredicateAt(field.camera.armedWhen, at(fieldPath, 'camera', 'armedWhen'));
          checkActionList(field.camera.onValue, at(fieldPath, 'camera', 'onValue'));
        } else if (field.camera) checkActionList(field.camera.onCapture, at(fieldPath, 'camera', 'onCapture'));
        checkActionList(field.do ?? [], at(fieldPath, 'do'));
        checkActionList(field.also ?? [], at(fieldPath, 'also'));
        const draft = field.key === undefined ? undefined : drafts.get(field.key)?.entry;
        const expected = field.control === 'toggle' ? 'boolean' : ['number', 'percent'].includes(field.control) ? 'number'
          : ['choice', 'segmented'].includes(field.control) ? 'choice' : field.control === 'time' ? 'time' : ['date', 'date-presets'].includes(field.control) ? 'date'
          : ['string-list', 'weekdays', 'records'].includes(field.control === 'weekday-select' ? 'weekdays' : field.control === 'repeating-group' ? 'records' : field.control) ? (field.control === 'weekday-select' ? 'weekdays' : field.control === 'repeating-group' ? 'records' : field.control) : 'text';
        const needsKey = !['button', 'note', 'attachments'].includes(field.control) && field.camera?.type !== 'photo';
        if (needsKey && !draft) add(field.key === undefined ? 'missing_required' : 'invalid_reference', at(fieldPath, 'key'));
        if (!needsKey && field.key !== undefined) add('invalid_combination', at(fieldPath, 'key'));
        if (draft && needsKey && draft.kind !== expected) add('binding_type', at(fieldPath, 'control'));
        if (field.control === 'date-presets') {
          if (!field.presets) add('missing_required', at(fieldPath, 'presets'));
        } else if (field.presets !== undefined || field.also !== undefined) add('invalid_combination', at(fieldPath, field.presets !== undefined ? 'presets' : 'also'));
        if (field.control === 'button') {
          if (!field.do) add('missing_required', at(fieldPath, 'do'));
        } else if (field.do !== undefined || field.role !== undefined) add('invalid_combination', at(fieldPath, field.do !== undefined ? 'do' : 'role'));
        if (field.control === 'note') {
          if (!field.value) add('missing_required', at(fieldPath, 'value'));
        } else if (field.value !== undefined) add('invalid_combination', at(fieldPath, 'value'));
        if (field.control === 'camera') {
          if (!field.camera) add('missing_required', at(fieldPath, 'camera'));
          else if (field.camera.type === 'photo') {
            const runs = field.camera.onCapture.filter(action => action.type === 'run');
            const carriesInput = runs.some(action => {
              const pending = [action.operation], seen = new Set<string>();
              while (pending.length) {
                const id = pending.pop()!; if (seen.has(id)) continue; seen.add(id);
                const operation = ops.get(id)?.entry;
                if (operation?.http?.upload) return true;
                if (operation?.data.some(entry => {
                  if (!('value' in entry) || entry.value === undefined) return false;
                  let found = false;
                  const readsInput = (operand: FormFlowOperand) => { if (operand.type === 'read' && operand.from.type === 'input') found = true; };
                  walkOperand(entry.value, '', readsInput);
                  if (entry.when) walkPredicate(entry.when, '', () => {}, readsInput);
                  return found;
                })) return true;
                pending.push(...operation?.then ?? []);
              }
              return false;
            });
            if (!runs.length || !carriesInput) add('invalid_value', at(fieldPath, 'camera', 'onCapture'));
          }
        } else if (field.camera !== undefined) add('invalid_combination', at(fieldPath, 'camera'));
        if (field.control === 'attachments') {
          if (!field.id) add('missing_required', at(fieldPath, 'id'));
          if (!field.attachments) add('missing_required', at(fieldPath, 'attachments'));
          else {
            const op = ops.get(field.attachments.operation)?.entry;
            if (!op) add('invalid_reference', at(fieldPath, 'attachments', 'operation'));
            else if (op.kind !== 'response' || op.mode !== 'blocking' || !op.http?.upload || op.id === flow.submit.operation || op.assign || op.then || op.status) add('invalid_combination', at(fieldPath, 'attachments', 'operation'));
            if (new Set(field.attachments.sources).size !== field.attachments.sources.length) add('duplicate_id', at(fieldPath, 'attachments', 'sources'));
            if (field.attachments.accept.some(type => type === '*/*')) add('invalid_value', at(fieldPath, 'attachments', 'accept'));
          }
        }
        if (field.control === 'repeating-group') {
          if (!field.repeat) add('missing_required', at(fieldPath, 'repeat'));
          if (field.repeat && draft?.kind === 'records') {
            field.repeat.fields.forEach((row, rowIndex) => {
              const sub = draft.fields?.find(item => item.key === row.key);
              if (!sub) add('invalid_reference', at(fieldPath, 'repeat', 'fields', rowIndex, 'key'));
              if (sub && (row.control === 'time' ? sub.kind !== 'time' : row.control === 'weekday-select' ? sub.kind !== 'weekdays' : row.control === 'toggle' ? sub.kind !== 'boolean' : row.control === 'number' || row.control === 'percent' ? sub.kind !== 'number' : row.control === 'choice' || row.control === 'segmented' ? sub.kind !== 'choice' : row.control === 'date' ? sub.kind !== 'date' : sub.kind !== 'text')) add('binding_type', at(fieldPath, 'repeat', 'fields', rowIndex, 'control'));
              for (const key of ['visibleWhen', 'enabledWhen'] as const) if (row[key]) {
                const parsed = checkPredicate(row[key]!, at(fieldPath, 'repeat', 'fields', rowIndex, key), false, { shape: { kind: 'object', fields: Object.fromEntries((draft.fields ?? []).map(item => [item.key, { shape: { kind: item.kind === 'weekdays' ? 'number' : item.kind === 'boolean' ? 'boolean' : item.kind === 'number' ? 'number' : 'string' } }])) } }, options.accountingObserver);
                issues.push(...parsed.issues); facts.push(parsed); options.expression?.(parsed);
              }
            });
          }
        }
      });
    });
  });

  const fieldCount = flow.steps.reduce((total, step) => total + step.groups.reduce((sum, group) => sum + group.fields.reduce((fields, field) => fields + 1 + (field.repeat?.fields.length ?? 0), 0), 0), 0);
  if (fieldCount > FORM_FLOW_LIMITS.fields) add('limit_exceeded', at(pointer, 'steps'));
  for (let index = 0; index < flow.steps.length; index++) {
    const targets = new Set<number>();
    for (const action of terminalActions.get(index) ?? []) {
      if (action.type === 'next' && index + 1 < flow.steps.length) targets.add(index + 1);
      if (action.type === 'goto') { const step = steps.get(action.step); if (step) targets.add(step.index); }
    }
    reachable.set(index, [...targets]);
  }
  const reached = new Set<number>([0]), queue = [0];
  while (queue.length) for (const target of reachable.get(queue.shift()!) ?? []) if (!reached.has(target)) { reached.add(target); queue.push(target); }
  flow.steps.forEach((_step, index) => { if (!reached.has(index)) add('invalid_reference', at(pointer, 'steps', index, 'id')); });
  if (![...submitSteps].some(index => reached.has(index))) add('invalid_reference', at(pointer, 'submit'));

  const submit = flow.submit;
  const submitOp = ops.get(submit.operation);
  if (!submitOp) add('invalid_reference', at(pointer, 'submit', 'operation'));
  else if (submitOp.entry.mode !== 'blocking') add('invalid_combination', at(pointer, 'submit', 'operation'));
  submit.ensure?.forEach((name, index) => {
    if (!ops.has(name)) add('invalid_reference', at(pointer, 'submit', 'ensure', index));
  });
  if (submit.requires) checkPredicateAt(submit.requires, at(pointer, 'submit', 'requires'));
  if (submit.requiresText) checkOperandAt(submit.requiresText, at(pointer, 'submit', 'requiresText'));
  checkOperandAt(submit.done.title, at(pointer, 'submit', 'done', 'title'));
  if (submit.done.message) checkOperandAt(submit.done.message, at(pointer, 'submit', 'done', 'message'));
  submit.refresh?.forEach((refresh, index) => {
    if ('providerId' in refresh) {
      const path = at(pointer, 'submit', 'refresh', index, 'providerId');
      if (options.providerIds && !options.providerIds.has(refresh.providerId)) add('invalid_reference', path);
      else options.providerReference?.(refresh.providerId, path);
    }
    if ('sourceId' in refresh) {
      const path = at(pointer, 'submit', 'refresh', index, 'sourceId');
      if (options.refreshSourceIds && !options.refreshSourceIds.has(refresh.sourceId)) add('invalid_reference', path);
      else options.sourceReference?.(refresh.sourceId, path);
    }
  });

  const visiting = new Set<string>(), visited = new Set<string>();
  let cyclic = false;
  const findCycles = (id: string, edge?: string) => {
    if (visiting.has(id)) { cyclic = true; if (edge) add('invalid_reference', edge); return; }
    if (visited.has(id)) return;
    visiting.add(id);
    const operation = ops.get(id)?.entry;
    operation?.then?.forEach((next, index) => {
      if (ops.has(next)) findCycles(next, at(pointer, 'operations', ops.get(id)!.index, 'then', index));
    });
    visiting.delete(id); visited.add(id);
  };
  operations.forEach(operation => findCycles(operation.id));
  if (!cyclic) {
    const longest = new Map<string, number>();
    const longestPath = (id: string): number => {
      const known = longest.get(id);
      if (known !== undefined) return known;
      const operation = ops.get(id)?.entry;
      const length = Math.max(0, ...(operation?.then ?? []).filter(next => ops.has(next)).map(next => 1 + longestPath(next)));
      longest.set(id, length);
      return length;
    };
    operations.forEach(operation => longestPath(operation.id));
    const reportedEdges = new Set<string>();
    const checkDepth = (id: string, depth: number, edge?: string) => {
      if (depth > FORM_FLOW_LIMITS.thenDepth + 1) {
        if (edge && !reportedEdges.has(edge)) { reportedEdges.add(edge); add('limit_exceeded', edge); }
        return;
      }
      if (depth - 1 + (longest.get(id) ?? 0) <= FORM_FLOW_LIMITS.thenDepth) return;
      const operation = ops.get(id)?.entry;
      operation?.then?.forEach((next, index) => {
        if (ops.has(next)) checkDepth(next, depth + 1, at(pointer, 'operations', ops.get(id)!.index, 'then', index));
      });
    };
    operations.forEach(operation => checkDepth(operation.id, 1));
  }
  return facts;
}

/** Capability ids a flow needs in addition to the existing operand, condition and navigation closure. */
export function formFlowCapabilities(flow: FormFlow): string[] {
  const capabilities = new Set<string>([FORM_FLOW_CAPABILITY]);
  if (flow.operations?.some(operation => operation.http)) capabilities.add(HTTP_REQUEST_CAPABILITY);
  const fields = flow.steps.flatMap(step => step.groups.flatMap(group => group.fields));
  if (fields.some(field => field.control === 'camera')) capabilities.add(FORM_CAMERA_CAPABILITY);
  if (flow.initialValues || flow.draft.some(draft => ['time', 'string-list', 'weekdays', 'records'].includes(draft.kind) || draft.optionsFrom)
    || flow.operations?.some(operation => operation.data.some(entry => 'draft' in entry && entry.draft !== undefined))) capabilities.add(FORM_FLOW_FIELDS_CAPABILITY);
  if (fields.some(field => field.control === 'attachments') || flow.operations?.some(operation => operation.data.some(entry => 'uploads' in entry && entry.uploads !== undefined))) {
    capabilities.add(FORM_ATTACHMENTS_CAPABILITY); capabilities.add(HTTP_REQUEST_CAPABILITY);
  }
  if (fields.some(field => field.repeat?.fields.some(row => row.visibleWhen))) capabilities.add('sh.visible-when@1');
  if (fields.some(field => field.repeat?.fields.some(row => row.enabledWhen))) capabilities.add('sh.enabled-when@1');
  const rowUses = (value: unknown, type: string): boolean => value !== null && typeof value === 'object' && (Array.isArray(value) ? value.some(item => rowUses(item, type)) : (value as { type?: string }).type === type || Object.values(value).some(item => rowUses(item, type)));
  const rows = fields.flatMap(field => field.repeat?.fields ?? []);
  if (rows.some(row => rowUses(row.visibleWhen, 'item') || rowUses(row.enabledWhen, 'item'))) capabilities.add('sh.pipeline-operands@1');
  if (rows.some(row => rowUses(row.visibleWhen, 'index') || rowUses(row.enabledWhen, 'index'))) { capabilities.add('sh.repeat@1'); capabilities.add('sh.pipeline-operands@1'); }
  const predicateTypes = new Set(['state', 'numeric', 'viewer', 'viewer-person', 'all', 'any', 'not', 'compare', 'in', 'exists', 'touched', 'operation']);
  const hasPredicate = (value: unknown): boolean => {
    if (value === null || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(hasPredicate);
    const record = value as Record<string, unknown>;
    if (record.type === 'literal') return false;
    const tagged = typeof record.type === 'string' && predicateTypes.has(record.type)
      && !(record.type === 'viewer' && Object.hasOwn(record, 'field'));
    return tagged || Object.values(record).some(hasPredicate);
  };
  if (hasPredicate(flow)) capabilities.add('sh.conditions@1');
  if (flow.steps.some(step => step.groups.some(group => group.visibleWhen !== undefined || group.fields.some(field => field.visibleWhen !== undefined))))
    capabilities.add('sh.visible-when@1');
  if (flow.steps.some(step => step.primary.enabledWhen !== undefined || step.secondary?.enabledWhen !== undefined
    || step.groups.some(group => group.fields.some(field => field.enabledWhen !== undefined)))) capabilities.add('sh.enabled-when@1');
  return [...capabilities].sort();
}

export const formFlowSampleKey = (nodeId: string, operationId: string) => `form-flow:${nodeId}:${operationId}`;

export interface FormFlowLowering<T> { document: T; unlowered: string[] }
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Writes a flow for a target build, without mutating the authored draft. */
export function lowerFormFlows<T>(document: T, target: readonly string[]): FormFlowLowering<T> {
  const unlowered: string[] = [];
  const supported = target.includes(FORM_FLOW_CAPABILITY);
  let changed = false;
  const lowerNode = (node: unknown, path: string): unknown => {
    if (!isRecord(node)) return node;
    let next = node;
    if (node.type === 'form' && isRecord(node.props) && node.props.flow !== undefined) {
      if (!supported) {
        if (!isRecord(node.props.fallback)) { unlowered.push(at(path, 'props', 'flow')); return node; }
        changed = true;
        return { ...node, props: node.props.fallback };
      }
      if (node.props.fallback !== undefined) {
        changed = true;
        const { fallback: _fallback, ...props } = node.props;
        next = { ...node, props };
      }
    }
    const lowerNodes = (nodes: unknown, nodesPath: string): unknown => {
      if (!Array.isArray(nodes)) return nodes;
      const nextNodes = nodes.map((child, index) => lowerNode(child, at(nodesPath, index)));
      return nextNodes.some((child, index) => child !== (nodes as unknown[])[index]) ? nextNodes : nodes;
    };
    if (node.type === 'local-tabs') {
      const nextTabs = Array.isArray(node.tabs) ? node.tabs.map((tab, index) => {
        if (!isRecord(tab)) return tab;
        const children = lowerNodes(tab.children, at(path, 'tabs', index, 'children'));
        return children === tab.children ? tab : { ...tab, children };
      }) : node.tabs;
      const nextBlocks = Array.isArray(node.blocks) ? node.blocks.map((block, index) => {
        if (!isRecord(block)) return block;
        const children = lowerNodes(block.children, at(path, 'blocks', index, 'children'));
        return children === block.children ? block : { ...block, children };
      }) : node.blocks;
      if (nextTabs !== node.tabs || nextBlocks !== node.blocks) return { ...next, ...(nextTabs !== node.tabs ? { tabs: nextTabs } : {}), ...(nextBlocks !== node.blocks ? { blocks: nextBlocks } : {}) };
      return next;
    }
    if ('children' in node && Array.isArray(node.children)) {
      const children = lowerNodes(node.children, at(path, 'children'));
      if (children !== node.children) return { ...next, children };
    }
    return next;
  };
  const lowerSurfaces = (surfaces: unknown, path: string): unknown => {
    if (!Array.isArray(surfaces)) return surfaces;
    const next = surfaces.map((surface, index) => {
      if (!isRecord(surface) || !Array.isArray(surface.components)) return surface;
      const existing = surface.components;
      const components = existing.map((node, offset) => lowerNode(node, at(path, index, 'components', offset)));
      return components.some((node, offset) => node !== existing[offset]) ? { ...surface, components } : surface;
    });
    return next.some((surface, index) => surface !== surfaces[index]) ? next : surfaces;
  };
  if (!isRecord(document)) return { document, unlowered };
  const pages = lowerSurfaces(document.pages, '/document/pages');
  const modals = lowerSurfaces(document.modals, '/document/modals');
  const levels = lowerSurfaces(document.levels, '/document/levels');
  const componentLibrary = Array.isArray(document.componentLibrary) ? document.componentLibrary.map((entry, index) => {
    if (!isRecord(entry)) return entry;
    const node = lowerNode(entry.node, at('/document/componentLibrary', index, 'node'));
    return node === entry.node ? entry : { ...entry, node };
  }) : document.componentLibrary;
  if (changed) return { document: { ...document,
    ...(pages !== document.pages ? { pages } : {}), ...(modals !== document.modals ? { modals } : {}),
    ...(levels !== document.levels ? { levels } : {}),
    ...(Array.isArray(document.componentLibrary) && componentLibrary !== document.componentLibrary ? { componentLibrary } : {}),
  } as T, unlowered };
  return { document, unlowered };
}
