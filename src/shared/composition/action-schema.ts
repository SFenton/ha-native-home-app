import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { formFlowOperandBase, formFlowPredicateBase, optimisticEntrySchema, type FormFlowOperand, type FormFlowPredicate } from './expression';
import { localValueSchema } from './shell';
import type { LocalValue } from './shell';
import { navigationAction } from './slots';
import type { Json } from '../types';
import { httpRequestAction } from './http-request';
import { playerActionSchema } from './stream';

const object = z.strictObject;
const text = (max: number) => z.string().min(1).max(max);
const bounded = (min: number, max: number) => z.number().int().min(min).max(max);
export const ACTION_LIMITS = {
  steps: 16, totalSteps: 32, depth: 3, calls: 16, prompts: 4, options: { min: 2, max: 12 },
  timeoutSeconds: { min: 1, max: 60 }, retries: { min: 1, max: 3 }, retryDelayMs: { min: 0, max: 5_000 },
  requestBytes: 2_097_152, responseBytes: 262_144, undoMs: { min: 3_000, max: 30_000, fallback: 5_000 },
  undoSteps: { min: 1, max: 8 }, undoDepth: 2, undoCalls: 4, assignPerCall: 8,
} as const;
export const ACTION_SEQUENCE_CAPABILITY = 'sh.action-sequence@1';
export const OPTIMISTIC_TARGETS_CAPABILITY = 'sh.optimistic-targets@1';
export const ACTION_UNDO_CAPABILITY = 'sh.action-undo@1';

export { optimisticEntrySchema };
export type OptimisticEntry = z.infer<typeof optimisticEntrySchema>;
export type LegacyOptimisticEntry = Extract<OptimisticEntry, { sourceId: string }>;
export type LocalOptimisticEntry = Extract<OptimisticEntry, { target: { type: 'local-state' } }>;
export type PipelineOptimisticEntry = Extract<OptimisticEntry, { target: { type: 'pipeline-item' } }>;
export type EntityOptimisticEntry = Extract<OptimisticEntry, { target: { type: 'ha-entity' } }>;
export const revertMs = (entry: OptimisticEntry): number | undefined => 'revertMs' in entry && entry.revertMs !== undefined ? entry.revertMs : 'revertAfterSeconds' in entry && entry.revertAfterSeconds !== undefined ? entry.revertAfterSeconds * 1000 : undefined;
export const refreshTargetSchema = z.union([object({ sourceId: id }), object({ providerId: id })]);
export type RefreshTarget = z.infer<typeof refreshTargetSchema>;
const stepBase = { id: id.optional(), when: formFlowPredicateBase.optional() };
export type CallStep = {
  type: 'call-service'; id?: string; when?: FormFlowPredicate; domain: string; service: string;
  target?: Partial<Record<'entity_id' | 'device_id' | 'area_id' | 'floor_id' | 'label_id', FormFlowOperand>>;
  data?: Extract<FormFlowOperand, { type: 'object' }>; confirmation?: { type: 'policy' } | { type: 'additional'; style: 'alert' | 'dialog'; title: string; message?: string; confirmLabel: string; cancelLabel: 'Cancel'; destructive: boolean; exemptUserIds?: string[]; when?: FormFlowPredicate };
  feedback?: 'policy'; optimistic?: OptimisticEntry[]; returnResponse?: true; timeoutSeconds?: number; idempotencyKey?: string; retrySafe?: true;
  retry?: { attempts: 1 | 2 | 3; delayMs: number }; okWhen?: FormFlowPredicate; failWhen?: FormFlowPredicate; failureText?: FormFlowOperand;
  assign?: { stateId: string; value: FormFlowOperand; when?: FormFlowPredicate }[]; onSuccess?: ActionStep[]; onError?: { steps: ActionStep[]; then: 'halt' | 'continue' };
};
export type ChooseStep = { type: 'choose-sheet'; id?: string; when?: FormFlowPredicate; title: string; message?: FormFlowOperand; cancelLabel: 'Cancel'; options: { id: string; label: string; symbol?: string; destructive?: true; steps?: ActionStep[] }[] };
const httpStepSchema = httpRequestAction.extend(stepBase);
export type HttpStep = Omit<z.infer<typeof httpStepSchema>, 'params' | 'body'> & { params: Record<string, FormFlowOperand>; body?: FormFlowOperand };
const callStepSchema: z.ZodType<CallStep> = z.strictObject({
  type: z.literal('call-service'), domain: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), service: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  target: z.strictObject({ entity_id: formFlowOperandBase.optional(), device_id: formFlowOperandBase.optional(), area_id: formFlowOperandBase.optional(), floor_id: formFlowOperandBase.optional(), label_id: formFlowOperandBase.optional() }).optional(),
  data: z.strictObject({ type: z.literal('object'), fields: z.record(text(160), formFlowOperandBase) }).optional(),
  confirmation: z.union([z.strictObject({ type: z.literal('policy') }), z.strictObject({ type: z.literal('additional'), style: z.enum(['alert', 'dialog']), title: text(240), message: text(2000).optional(), confirmLabel: text(240), cancelLabel: z.literal('Cancel'), destructive: z.boolean(), exemptUserIds: z.array(text(160)).min(1).max(32).optional(), when: formFlowPredicateBase.optional() })]).optional(),
  feedback: z.literal('policy').optional(),
  id: id.optional(), when: formFlowPredicateBase.optional(), optimistic: z.array(optimisticEntrySchema).max(16).optional(),
  returnResponse: z.literal(true).optional(), timeoutSeconds: bounded(1, 60).optional(), idempotencyKey: text(160).optional(), retrySafe: z.literal(true).optional(),
  retry: object({ attempts: z.union([z.literal(1), z.literal(2), z.literal(3)]), delayMs: bounded(0, 5000) }).optional(),
  okWhen: formFlowPredicateBase.optional(), failWhen: formFlowPredicateBase.optional(), failureText: formFlowOperandBase.optional(),
  assign: z.array(object({ stateId: id, value: formFlowOperandBase, when: formFlowPredicateBase.optional() })).max(8).optional(),
  onSuccess: z.lazy(() => z.array(actionStepSchema).min(1).max(16)).optional(),
  onError: z.lazy(() => object({ steps: z.array(actionStepSchema).min(1).max(16), then: z.enum(['halt', 'continue']) })).optional(),
});
const localStep = object({ ...stepBase, type: z.literal('set-local'), stateId: id, value: z.union([localValueSchema, formFlowOperandBase]) });
const refreshStep = object({ ...stepBase, type: z.literal('refresh'), target: refreshTargetSchema, timeoutSeconds: bounded(1, 60).optional(), required: z.literal(true).optional() });
const showStep = object({ ...stepBase, type: z.literal('show'), optimistic: z.array(optimisticEntrySchema).max(16) });
const confirmStep = object({ ...stepBase, type: z.literal('confirm'), style: z.enum(['alert', 'dialog']), title: text(240), message: formFlowOperandBase.optional(), confirmLabel: text(240), cancelLabel: z.literal('Cancel'), destructive: z.boolean(), exemptUserIds: z.array(text(160)).min(1).max(32).optional() });
const chooseStep: z.ZodType<ChooseStep> = object({ ...stepBase, type: z.literal('choose-sheet'), title: text(240), message: formFlowOperandBase.optional(), cancelLabel: z.literal('Cancel'), options: z.array(object({
  id, label: text(240), symbol: text(160).optional(), destructive: z.literal(true).optional(), steps: z.lazy(() => z.array(actionStepSchema).min(1).max(16)).optional(),
})).min(2).max(12) });
const actionStepSchema: z.ZodType<ActionStep> = z.lazy(() => z.union([
  callStepSchema, httpStepSchema, localStep, object({ ...stepBase, type: z.literal('navigate'), action: z.union([navigationAction, object({ type: z.literal('back') }), object({ type: z.literal('dismiss'), scope: z.literal('current-modal') })]) }),
  refreshStep, object({ ...stepBase, type: z.literal('capture'), id, value: object({ type: z.literal('object'), fields: z.record(text(160), formFlowOperandBase) }) }), showStep, confirmStep, chooseStep,
  playerActionSchema.extend(stepBase), object({ ...stepBase, type: z.literal('sequence'), steps: z.array(z.json()) }),
]));
export type ActionStep = CallStep | HttpStep | z.infer<typeof localStep> | { type: 'navigate'; id?: string; when?: FormFlowPredicate; action: z.infer<typeof navigationAction> | { type: 'back' } | { type: 'dismiss'; scope: 'current-modal' } }
  | z.infer<typeof refreshStep> | { type: 'capture'; id: string; when?: FormFlowPredicate; value: Extract<FormFlowOperand, { type: 'object' }> } | z.infer<typeof showStep> | z.infer<typeof confirmStep> | ChooseStep | (z.infer<typeof playerActionSchema> & { id?: string; when?: FormFlowPredicate }) | { type: 'sequence'; id?: string; when?: FormFlowPredicate; steps: Json[] };
export const undoSchema = z.union([
  object({ message: formFlowOperandBase, label: text(24).optional(), durationMs: bounded(3000, 30000).optional(), action: object({ steps: z.array(actionStepSchema).min(1).max(8) }) }),
  object({ message: formFlowOperandBase, label: text(24).optional(), durationMs: bounded(3000, 30000).optional(), rollback: z.literal(true) }),
]);
export type UndoSpec = z.infer<typeof undoSchema>;
export const sequenceActionSchema = object({ type: z.literal('sequence'), steps: z.array(actionStepSchema).min(1).max(16), failureText: formFlowOperandBase.optional(), undo: undoSchema.optional() });
export type SequenceAction = z.infer<typeof sequenceActionSchema>;

export function localOperand(value: unknown): value is FormFlowOperand {
  return typeof value === 'object' && value !== null && 'type' in value && ['literal', 'read', 'format', 'math', 'condition', 'choose', 'control', 'viewer', 'object', 'list', 'map', 'count', 'list-includes', 'list-count', 'raw-state', 'last-changed', 'clock', 'date', 'index', 'item', 'param', 'step', 'section', 'collection', 'text', 'calendar', 'present-arg'].includes(String(value.type));
}
export function localScalar(value: unknown): value is LocalValue {
  return typeof value === 'object' && value !== null && 'type' in value && ['string', 'number', 'boolean'].includes(String(value.type));
}
export function visitActionSteps(steps: readonly ActionStep[], fn: (step: ActionStep, depth: number) => void, depth = 0): void {
  for (const step of steps) {
    fn(step, depth);
    if (step.type === 'call-service') { if (step.onSuccess) visitActionSteps(step.onSuccess, fn, depth + 1); if (step.onError) visitActionSteps(step.onError.steps, fn, depth + 1); }
    if (step.type === 'choose-sheet') for (const option of step.options) if (option.steps) visitActionSteps(option.steps, fn, depth + 1);
  }
}
