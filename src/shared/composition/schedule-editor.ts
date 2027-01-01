import { z } from 'zod/v4';
import type { CompositionIssue } from './json';
import { symbol, text } from './slots';

export const SCHEDULE_EDITOR_CAPABILITY = 'sh.schedule-editor@1';
const object = z.strictObject;
const finite = z.number().refine(Number.isFinite);
const scalar = z.union([z.string(), finite, z.boolean()]);
const choiceValue = z.union([z.string(), finite]);
const key = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
export const scheduleWeekdaySchema = z.enum(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
export const scheduleWeekdays = scheduleWeekdaySchema.options;
export const scheduleTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = z.string().regex(scheduleTimePattern);
export const scheduleEditorConditionSchema = object({
  field: z.string(), equals: scalar.optional(), notEquals: scalar.optional(),
});
const common = { key, label: text(80), visibleWhen: scheduleEditorConditionSchema.optional(), valueWhenHidden: scalar.optional() };
export const scheduleEditorFieldSchema = z.discriminatedUnion('kind', [
  object({ ...common, kind: z.literal('choice'), style: z.enum(['menu', 'grid']).optional(),
    options: z.array(object({ value: choiceValue, label: text(80), icon: symbol.optional() })).min(1).max(16), defaultValue: choiceValue }),
  object({ ...common, kind: z.literal('number'), style: z.enum(['dial', 'stepper']).optional(),
    min: finite, max: finite, step: finite.refine(value => value > 0), unit: text(16).optional(), color: text(64).optional(),
    trails: z.array(object({ from: finite, to: finite, color: text(64) })).min(1).max(6).optional(), defaultValue: finite }),
  object({ ...common, kind: z.literal('boolean'), icon: symbol.optional(), defaultValue: z.boolean() }),
  object({ ...common, kind: z.literal('text'), placeholder: z.string().max(80).optional(),
    maxLength: z.number().int().min(1).max(200).optional(), defaultValue: z.string().max(200) }),
]);
export const scheduleEditorSummaryRuleSchema = object({ when: scheduleEditorConditionSchema.optional(), template: text(160) });
export const scheduleEditorPropsSchema = object({
  scheduleId: text(120), scheduleEntityId: z.string().regex(/^schedule\.[a-z0-9_]+$/),
  enabledEntityId: z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/).optional(),
  vacationEntityId: z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/).optional(), itemIcon: symbol.optional(),
  labels: object({ add: text(80), empty: text(240), loading: text(120), readOnly: text(240), activeSuffix: text(60),
    newTitle: text(80), editTitle: text(80), deleteConfirm: text(80), nameLabel: text(60) }),
  defaults: object({ label: text(40), days: z.array(scheduleWeekdaySchema).min(1).max(7), start: time, end: time }),
  fields: z.array(scheduleEditorFieldSchema).max(16), summary: z.array(scheduleEditorSummaryRuleSchema).max(8),
});
export type ScheduleEditorProps = z.infer<typeof scheduleEditorPropsSchema>;
export type ScheduleEditorField = z.infer<typeof scheduleEditorFieldSchema>;
export type ScheduleEditorCondition = z.infer<typeof scheduleEditorConditionSchema>;
export type ScheduleWeekday = z.infer<typeof scheduleWeekdaySchema>;
const reserved = new Set(['rule_id', 'label', 'rule_days', 'start_time', 'end_time']);
export const scheduleFieldValueType = (field: ScheduleEditorField, value: unknown): boolean =>
  field.kind === 'choice' ? typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
    : field.kind === 'number' ? typeof value === 'number' && Number.isFinite(value)
      : field.kind === 'boolean' ? typeof value === 'boolean' : typeof value === 'string';

/** Semantic faults of a structurally decoded schedule editor, with pointers to authored fields. */
export function checkScheduleEditor(props: ScheduleEditorProps, at: string): { issues: CompositionIssue[] } {
  const issues: CompositionIssue[] = [];
  const add = (code: CompositionIssue['code'], path: string) => issues.push({ code, pointer: `${at}/props/${path}` });
  const known = new Set<string>();
  if (new Set(props.defaults.days).size !== props.defaults.days.length) add('duplicate_id', 'defaults/days');
  props.fields.forEach((field, index) => {
    const p = `fields/${index}`;
    if (known.has(field.key)) add('duplicate_id', `${p}/key`);
    if (reserved.has(field.key)) add('invalid_value', `${p}/key`);
    known.add(field.key);
    if (field.valueWhenHidden !== undefined && !scheduleFieldValueType(field, field.valueWhenHidden)) add('invalid_value', `${p}/valueWhenHidden`);
    if (field.kind === 'choice') {
      const values = new Set(field.options.map(option => option.value));
      if (values.size !== field.options.length) add('duplicate_id', `${p}/options`);
      if (!values.has(field.defaultValue)) add('invalid_value', `${p}/defaultValue`);
    }
    if (field.kind === 'number') {
      if (field.min >= field.max) add('invalid_combination', `${p}/min`);
      if (field.defaultValue < field.min || field.defaultValue > field.max) add('invalid_value', `${p}/defaultValue`);
      field.trails?.forEach((trail, offset) => {
        if (trail.from >= trail.to || trail.from < field.min || trail.to > field.max) add('invalid_value', `${p}/trails/${offset}`);
      });
    }
    if (field.kind === 'text' && field.defaultValue.length > (field.maxLength ?? 200)) add('invalid_value', `${p}/defaultValue`);
  });
  const condition = (item: ScheduleEditorCondition, path: string, owner?: string) => {
    if (!known.has(item.field) || item.field === owner) add('unknown_reference', `${path}/field`);
    if (Object.hasOwn(item, 'equals') === Object.hasOwn(item, 'notEquals')) add('invalid_combination', path);
  };
  props.fields.forEach((field, index) => { if (field.visibleWhen) condition(field.visibleWhen, `fields/${index}/visibleWhen`, field.key); });
  props.summary.forEach((rule, index) => { if (rule.when) condition(rule.when, `summary/${index}/when`); });
  return { issues };
}
