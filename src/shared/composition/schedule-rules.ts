import { scheduleFieldValueType, scheduleTimePattern, scheduleWeekdays, type ScheduleEditorCondition, type ScheduleEditorField, type ScheduleEditorProps, type ScheduleWeekday } from './schedule-editor';
export type { ScheduleWeekday } from './schedule-editor';

export interface HassScheduleBlock { from: string; to: string; data: Record<string, unknown> }
export interface HassSchedule { id: string; name?: string; icon?: string; days: Partial<Record<ScheduleWeekday, HassScheduleBlock[]>>; [key: string]: unknown }
export type HassScheduleUpdatePayload = { type: 'schedule/update'; schedule_id: string; name?: string; icon?: string } & Record<ScheduleWeekday, HassScheduleBlock[]>;
export interface GenericScheduleRule { id: string; label: string; days: ScheduleWeekday[]; start: string; end: string; time?: string; enabled?: boolean; values: Record<string, unknown>; extras?: Record<string, unknown> }
export interface ScheduleConflict { ruleId: string; otherRuleId: string; day: ScheduleWeekday }
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const timeValue = (value: unknown): value is string => typeof value === 'string' && scheduleTimePattern.test(value);
const endpoint = (value: unknown): string | undefined => {
  if (value === '24:00' || value === '24:00:00') return '24:00';
  if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)) return value.slice(0, 5);
  return timeValue(value) ? value : undefined;
};
const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const nextDay = (day: ScheduleWeekday): ScheduleWeekday => scheduleWeekdays[(scheduleWeekdays.indexOf(day) + 1) % 7];
const knownBlock = new Set(['from', 'to', 'data']);
const knownData = new Set(['rule_id', 'label', 'rule_days', 'start_time', 'end_time']);
export function parseScheduleRuleDays(value: unknown): ScheduleWeekday[] {
  const days = typeof value === 'string' ? value.split(',').map(day => day.trim()) : Array.isArray(value) ? value.filter((day): day is string => typeof day === 'string').map(day => day.trim()) : [];
  return scheduleWeekdays.filter(day => days.includes(day));
}
export function parseHassSchedule(json: unknown): { schedule?: HassSchedule; hasUnsupportedBlocks: boolean } {
  if (!record(json) || typeof json.id !== 'string') return { hasUnsupportedBlocks: true };
  const topLevel = Object.keys(json).some(key => scheduleWeekdays.includes(key as ScheduleWeekday)) || 'name' in json || 'icon' in json;
  if (!record(json.days) && !topLevel) return { hasUnsupportedBlocks: true };
  const days: HassSchedule['days'] = {};
  let hasUnsupportedBlocks = false;
  if (json.days !== undefined && !record(json.days)) hasUnsupportedBlocks = true;
  const rawDays = record(json.days) ? json.days : Object.fromEntries(Object.entries(json).filter(([key]) => !['id', 'name', 'icon'].includes(key)));
  for (const [day, value] of Object.entries(rawDays)) {
    if (!scheduleWeekdays.includes(day as ScheduleWeekday) || !Array.isArray(value)) { hasUnsupportedBlocks = true; continue; }
    days[day as ScheduleWeekday] = value.flatMap(block => {
      if (!record(block) || Object.keys(block).some(key => !knownBlock.has(key)) || !endpoint(block.from) || !endpoint(block.to) || !record(block.data)) { hasUnsupportedBlocks = true; return []; }
      if (Object.keys(block.data).some(key => !knownData.has(key) && !/^[a-z][a-z0-9_]{0,63}$/.test(key))) hasUnsupportedBlocks = true;
      return [{ from: endpoint(block.from)!, to: endpoint(block.to)!, data: block.data }];
    });
  }
  const metadata = { ...json };
  for (const day of scheduleWeekdays) delete metadata[day];
  delete metadata.days;
  return { schedule: { ...metadata, id: json.id, ...(typeof json.name === 'string' ? { name: json.name } : {}), ...(typeof json.icon === 'string' ? { icon: json.icon } : {}), days }, hasUnsupportedBlocks };
}
export function scheduleConditionMatches(condition: ScheduleEditorCondition, values: GenericScheduleRule['values']): boolean {
  const value = values[condition.field];
  if (Object.hasOwn(condition, 'equals')) return value === condition.equals;
  if (Object.hasOwn(condition, 'notEquals')) return value !== condition.notEquals;
  return false;
}
export function isFieldVisible(field: ScheduleEditorField, values: GenericScheduleRule['values']): boolean {
  return !field.visibleWhen || scheduleConditionMatches(field.visibleWhen, values);
}
const fieldValue = (field: ScheduleEditorField, value: unknown): string | number | boolean => {
  if (field.kind === 'choice') return field.options.some(option => option.value === value) ? value as string | number : field.defaultValue;
  if (field.kind === 'number') return typeof value === 'number' && Number.isFinite(value) ? Math.max(field.min, Math.min(field.max, value)) : field.defaultValue;
  if (field.kind === 'boolean') return typeof value === 'boolean' ? value : field.defaultValue;
  return typeof value === 'string' ? value.slice(0, field.maxLength ?? 200) : field.defaultValue;
};
export const scheduleDefaultValues = (props: ScheduleEditorProps): GenericScheduleRule['values'] =>
  Object.fromEntries(props.fields.map(field => [field.key, field.defaultValue]));
export function newScheduleRule(props: ScheduleEditorProps, id: string): GenericScheduleRule {
  return { id, label: props.defaults.label, days: [...props.defaults.days], start: props.defaults.start ?? props.defaults.time ?? '', end: props.defaults.end ?? '', ...(props.timeMode === 'point' ? { time: props.defaults.time ?? '' } : {}), values: scheduleDefaultValues(props) };
}
export function extractScheduleRules(schedule: HassSchedule, props: ScheduleEditorProps): GenericScheduleRule[] {
  const found = new Map<string, GenericScheduleRule>();
  for (const day of scheduleWeekdays) for (const block of schedule.days[day] ?? []) {
    const data = block.data;
    if (typeof data.rule_id !== 'string' || !data.rule_id) continue;
    const existing = found.get(data.rule_id);
    const days = parseScheduleRuleDays(data.rule_days);
    if (existing) {
      if (!days.length && block.from === existing.start && !existing.days.includes(day)) existing.days.push(day);
      continue;
    }
    const values = Object.fromEntries(props.fields.map(field => [field.key, fieldValue(field, data[field.key])]));
    const start = endpoint(data.start_time) ?? endpoint(block.from), end = endpoint(data.end_time) ?? endpoint(block.to);
    if (!start || !end || start === '24:00' || end === '24:00') continue;
    found.set(data.rule_id, { id: data.rule_id, label: typeof data.label === 'string' && data.label.trim() ? data.label : props.defaults.label,
      days: days.length ? [...new Set(days)] : [day], start, end, values });
  }
  return [...found.values()].map(rule => ({ ...rule, days: scheduleWeekdays.filter(day => rule.days.includes(day)) })).sort((a, b) => minute(a.start) - minute(b.start) || a.label.localeCompare(b.label));
}
export function buildScheduleDays(rules: GenericScheduleRule[], props: ScheduleEditorProps): Record<ScheduleWeekday, HassScheduleBlock[]> {
  const days: Record<ScheduleWeekday, HassScheduleBlock[]> = { sunday: [], monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] };
  for (const rule of rules) for (const day of parseScheduleRuleDays(rule.days)) {
    const values = Object.fromEntries(props.fields.map(field => [field.key, !isFieldVisible(field, rule.values) && field.valueWhenHidden !== undefined
      ? field.valueWhenHidden : fieldValue(field, rule.values[field.key])]));
    const data = { rule_id: rule.id, label: rule.label, rule_days: parseScheduleRuleDays(rule.days).join(','), start_time: rule.start, end_time: rule.end, ...values };
    const overnight = minute(rule.end) <= minute(rule.start);
    const add = (day: ScheduleWeekday, from: string, to: string) => { days[day]!.push({ from, to, data }); };
    add(day, rule.start, overnight ? '24:00' : rule.end);
    if (overnight && rule.end !== '00:00') add(nextDay(day), '00:00', rule.end);
  }
  for (const day of scheduleWeekdays) days[day]!.sort((a, b) => minute(a.from) - minute(b.from) || a.from.localeCompare(b.from));
  return days;
}
export function detectScheduleConflicts(rules: GenericScheduleRule[], props: ScheduleEditorProps): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  if (props.overlap === 'allow') return conflicts;
  if ((props.timeMode ?? 'range') === 'range' && props.storage !== 'json') rules = rules.filter(rule => rule.start !== rule.end);
  if (props.timeMode === 'point' || props.timeMode === 'none') {
    for (const day of scheduleWeekdays) {
      const entries = rules.filter(rule => rule.enabled !== false && rule.days.includes(day));
      for (let a = 0; a < entries.length; a++) for (let b = a + 1; b < entries.length; b++)
        if (props.timeMode === 'none' || (entries[a].time ?? entries[a].start) === (entries[b].time ?? entries[b].start)) conflicts.push({ ruleId: entries[a].id, otherRuleId: entries[b].id, day });
    }
    return conflicts;
  }
  for (const day of scheduleWeekdays) {
    const ranges = rules.filter(rule => rule.enabled !== false).flatMap(rule => {
      const range = (start: number, end: number) => [{ ruleId: rule.id, start, end }];
      const previous = scheduleWeekdays[(scheduleWeekdays.indexOf(day) + 6) % 7];
      const start = minute(rule.start), end = minute(rule.end);
      const ranges = rule.days.includes(day) ? (end <= start ? range(start, 1440) : range(start, end)) : [];
      return rule.days.includes(previous) && end <= start && end > 0 ? [...ranges, ...range(0, end)] : ranges;
    });
    for (let a = 0; a < ranges.length; a++) for (let b = a + 1; b < ranges.length; b++) {
      if (ranges[a].ruleId !== ranges[b].ruleId && ranges[a].start < ranges[b].end && ranges[b].start < ranges[a].end
        && !conflicts.some(item => item.day === day && ((item.ruleId === ranges[a].ruleId && item.otherRuleId === ranges[b].ruleId) || (item.ruleId === ranges[b].ruleId && item.otherRuleId === ranges[a].ruleId))))
        conflicts.push({ ruleId: ranges[a].ruleId, otherRuleId: ranges[b].ruleId, day });
    }
  }
  return conflicts;
}
export interface JsonScheduleDocument { version: 1; entries: { id: string; label?: string; days: ScheduleWeekday[]; start?: string; end?: string; time?: string; enabled?: boolean; values?: Record<string, unknown>; [key: string]: unknown }[]; [key: string]: unknown }
export function parseJsonSchedule(value: unknown, mode?: ScheduleEditorProps['timeMode']): { document: JsonScheduleDocument; readOnly: boolean } {
      if (value === null || value === undefined) return { document: { version: 1, entries: [] }, readOnly: false };
      if (typeof value === 'string' && value.length <= 65_536) { try { value = JSON.parse(value); } catch { return { document: { version: 1, entries: [] }, readOnly: true }; } }
      if (!record(value) || value.version !== 1 || !Array.isArray(value.entries)) return { document: { version: 1, entries: [] }, readOnly: true };
      const ids = new Set<string>();
      const entries = value.entries.filter((entry): entry is JsonScheduleDocument['entries'][number] => {
        if (!record(entry) || typeof entry.id !== 'string' || !entry.id.trim() || ids.has(entry.id)) return false;
        ids.add(entry.id);
        if (!Array.isArray(entry.days) || !entry.days.length || !entry.days.every(day => typeof day === 'string' && scheduleWeekdays.includes(day as ScheduleWeekday))) return false;
        if (entry.label !== undefined && typeof entry.label !== 'string' || entry.enabled !== undefined && typeof entry.enabled !== 'boolean') return false;
        if (entry.values !== undefined && !record(entry.values)) return false;
        if (['time', 'start', 'end'].some(key => entry[key] !== undefined && !timeValue(entry[key]))) return false;
        const entryMode = mode ?? (entry.time !== undefined ? 'point' : entry.start !== undefined || entry.end !== undefined ? 'range' : undefined);
        if (entryMode === 'point') return timeValue(entry.time) && entry.start === undefined && entry.end === undefined;
        if (entryMode === 'range') return timeValue(entry.start) && timeValue(entry.end) && entry.time === undefined;
        if (entryMode === 'none') return entry.time === undefined && entry.start === undefined && entry.end === undefined;
        return false;
      });
      return { document: { ...value, version: 1, entries }, readOnly: entries.length !== value.entries.length };
    }
export function jsonScheduleRules(document: JsonScheduleDocument): GenericScheduleRule[] {
      return document.entries.map(entry => ({ id: entry.id, label: entry.label ?? '', days: scheduleWeekdays.filter(day => entry.days.includes(day)), start: entry.start ?? entry.time ?? '', end: entry.end ?? '', time: entry.time, enabled: entry.enabled, values: { ...entry.values }, extras: Object.fromEntries(Object.entries(entry).filter(([key]) => !['id', 'label', 'days', 'start', 'end', 'time', 'enabled', 'values'].includes(key))) }));
    }
export function buildJsonSchedule(rules: GenericScheduleRule[], props: ScheduleEditorProps, previous: JsonScheduleDocument = { version: 1, entries: [] }): JsonScheduleDocument {
      const entries: JsonScheduleDocument['entries'] = rules.map(rule => ({ ...rule.extras, id: rule.id, ...(props.entryNames === false ? {} : { label: rule.label }), days: scheduleWeekdays.filter(day => rule.days.includes(day)), ...(props.timeMode === 'point' ? { time: rule.time ?? rule.start } : props.timeMode === 'none' ? {} : { start: rule.start, end: rule.end }), ...(props.entryEnabled ? { enabled: rule.enabled ?? props.entryEnabled.defaultValue } : {}), values: { ...previous.entries.find(entry => entry.id === rule.id)?.values, ...rule.values } }));
      return { ...previous, version: 1, entries: entries.sort((a, b) => scheduleWeekdays.indexOf(a.days[0]) - scheduleWeekdays.indexOf(b.days[0]) || String(a.time ?? a.start ?? '').localeCompare(String(b.time ?? b.start ?? '')) || a.id.localeCompare(b.id)) };
    }
export function copyScheduleDays(rules: GenericScheduleRule[], source: GenericScheduleRule[], targets: ScheduleWeekday[], policy: 'keep' | 'replace', id: () => string): GenericScheduleRule[] {
      const selected = new Set(source.map(rule => rule.id));
      const next = policy === 'replace' ? rules.map(rule => selected.has(rule.id) ? rule : ({ ...rule, days: rule.days.filter(day => !targets.includes(day)) })).filter(rule => rule.days.length) : [...rules];
      return [...next, ...source.map(rule => ({ ...rule, id: id(), days: [...targets], values: structuredClone(rule.values), extras: structuredClone(rule.extras) }))];
    }
export function scheduleUpdatePayload(schedule: HassSchedule, rules: GenericScheduleRule[], props: ScheduleEditorProps): HassScheduleUpdatePayload {
  return { type: 'schedule/update', schedule_id: schedule.id, ...(schedule.name ? { name: schedule.name } : {}), ...(schedule.icon ? { icon: schedule.icon } : {}), ...buildScheduleDays(rules, props) };
}
export function formatScheduleDays(days: readonly ScheduleWeekday[]): string {
  if (days.length === 7 && scheduleWeekdays.every(day => days.includes(day))) return 'Every day';
  if (days.length === 5 && scheduleWeekdays.slice(1, 6).every(day => days.includes(day))) return 'Weekdays';
  if (days.length === 2 && days.includes('sunday') && days.includes('saturday')) return 'Weekends';
  return scheduleWeekdays.filter(day => days.includes(day)).map(day => day[0].toUpperCase() + day.slice(1, 3)).join(', ');
}
export function formatScheduleTime(hhmm: string): string {
  if (!timeValue(hhmm)) return hhmm;
  const [hour, min] = hhmm.split(':').map(Number);
  return `${hour % 12 || 12}:${String(min).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
export function formatScheduleSummary(rule: GenericScheduleRule, props: ScheduleEditorProps): string {
  const parts = props.summary.filter(item => !item.when || scheduleConditionMatches(item.when, rule.values)).map(item =>
    item.template.replace(/\{([a-z][a-z0-9_]*)(:label)?\}/g, (_, key: string, label: string | undefined) => {
      const field = props.fields.find(field => field.key === key);
      if (!field || !isFieldVisible(field, rule.values)) return '';
      const value = rule.values[key];
      if (label && field.kind === 'choice') return field.options.find(option => option.value === value)?.label ?? '';
      return value === undefined ? '' : String(value);
    }));
  return parts.filter(part => part.trim()).join(' · ');
}
