import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { checkScheduleEditor, scheduleEditorPropsSchema, SCHEDULE_EDITOR_CAPABILITY } from '../src/shared/composition/schedule-editor';
import { buildJsonSchedule, buildScheduleDays, copyScheduleDays, detectScheduleConflicts, extractScheduleRules, formatScheduleDays, formatScheduleSummary, formatScheduleTime, isFieldVisible, jsonScheduleRules, newScheduleRule, parseHassSchedule, parseJsonSchedule, scheduleUpdatePayload } from '../src/shared/composition/schedule-rules';
import { scheduleDocument, scheduleFields, scheduleProps } from './support/schedule-editor';

describe('schedule editor', () => {
  it('compiles as a shipped generic capability and validates strict shapes', () => {
    const props = scheduleProps(scheduleFields());
    expect(scheduleEditorPropsSchema.safeParse(props).success).toBe(true);
    expect(checkScheduleEditor(props, '/node').issues).toEqual([]);
    expect(compileCompositionDocument(scheduleDocument(props)).capabilities).toContain(SCHEDULE_EDITOR_CAPABILITY);
    expect(scheduleEditorPropsSchema.safeParse({ ...props, extra: 1 }).success).toBe(false);
    expect(scheduleEditorPropsSchema.safeParse({ ...props, fields: [{ ...props.fields[0], key: 'bad-key' }] }).success).toBe(false);
  });
  it('reports duplicate and reserved keys, references and exact condition operands', () => {
    const props = scheduleProps(scheduleFields());
    props.fields.push({ ...props.fields[0] });
    props.fields[1].key = 'rule_id';
    props.fields[2].visibleWhen = { field: 'unknown', equals: 'yes', notEquals: 'no' };
    props.summary = [{ when: { field: 'absent' }, template: '{mode}' }];
    expect(checkScheduleEditor(props, '/node').issues).toEqual(expect.arrayContaining([
      { code: 'duplicate_id', pointer: '/node/props/fields/6/key' }, { code: 'invalid_value', pointer: '/node/props/fields/1/key' },
      { code: 'unknown_reference', pointer: '/node/props/fields/2/visibleWhen/field' }, { code: 'invalid_combination', pointer: '/node/props/fields/2/visibleWhen' },
      { code: 'invalid_combination', pointer: '/node/props/summary/0/when' },
    ]));
  });
  it('validates choices, values, ranges, trails and unique days', () => {
    const props = scheduleProps(scheduleFields());
    const choice = props.fields[0]; if (choice.kind !== 'choice') throw Error();
    choice.defaultValue = 'none'; choice.options.push({ value: 'auto', label: 'Duplicate' });
    const number = props.fields[2]; if (number.kind !== 'number') throw Error();
    number.defaultValue = 50; number.trails = [{ from: 0, to: 40, color: 'red' }];
    props.fields[4].valueWhenHidden = 'wrong'; props.defaults.days.push('monday');
    expect(checkScheduleEditor(props, '/node').issues).toEqual(expect.arrayContaining([
      { code: 'invalid_value', pointer: '/node/props/fields/0/defaultValue' }, { code: 'duplicate_id', pointer: '/node/props/fields/0/options' },
      { code: 'invalid_value', pointer: '/node/props/fields/2/defaultValue' }, { code: 'invalid_value', pointer: '/node/props/fields/2/trails/0' },
      { code: 'invalid_value', pointer: '/node/props/fields/4/valueWhenHidden' }, { code: 'duplicate_id', pointer: '/node/props/defaults/days' },
    ]));
  });
});

describe('generic schedule rules', () => {
  it('unifies point time, rejects invalid JSON times and preserves nested unknown values', () => {
    const props = { ...scheduleProps(), storage: 'json' as const, timeMode: 'point' as const, defaults: { label: 'Entry', days: ['monday' as const], time: '07:00' } };
    const first = newScheduleRule(props, 'first');
    expect(first.time).toBe('07:00');
    const parsed = parseJsonSchedule({ version: 1, extra: { keep: true }, entries: [{ id: 'second', days: ['monday'], time: '09:00', extra: [1, 2], values: { nested: { keep: 1 } } }] });
    const second = jsonScheduleRules(parsed.document)[0];
    expect(second.start).toBe('09:00');
    expect(detectScheduleConflicts([first, { ...second, time: '07:00', start: '09:00' }], props)).toHaveLength(1);
    expect(parseJsonSchedule({ version: 1, entries: [{ id: 'bad', days: ['monday'], time: 'bad' }] }).readOnly).toBe(true);
    expect(buildJsonSchedule([second], props, parsed.document)).toMatchObject({ extra: { keep: true }, entries: [{ extra: [1, 2], values: { nested: { keep: 1 } } }] });
    const copied = copyScheduleDays([first, second], [first], ['tuesday'], 'replace', () => 'copy');
    expect(copied.some(rule => rule.id === 'first' && rule.days.includes('monday'))).toBe(true);
    for (const entry of [{ id: '', days: ['monday'], time: '07:00' }, { id: 'x', days: [], time: '07:00' }, { id: 'x', days: ['monday'] }, { id: 'x', days: ['monday'], time: '07:00', label: 2 }, { id: 'x', days: ['monday'], time: '07:00', enabled: 'yes' }]) expect(parseJsonSchedule({ version: 1, entries: [entry] }, 'point').readOnly).toBe(true);
    expect(parseJsonSchedule({ version: 1, entries: [{ id: 'x', days: ['monday'], start: '07:00' }] }, 'range').readOnly).toBe(true);
    expect(parseJsonSchedule({ version: 1, entries: [{ id: 'x', days: ['monday'], time: '07:00' }, { id: 'x', days: ['tuesday'], time: '08:00' }] }, 'point').readOnly).toBe(true);
    const original = { ...first, values: { nested: { keep: 1 } }, extras: { nested: { keep: 2 } } };
    const clone = copyScheduleDays([original], [original], ['tuesday'], 'keep', () => 'clone')[1];
    (clone.values.nested as { keep: number }).keep = 9; (clone.extras!.nested as { keep: number }).keep = 9;
    expect(original.values.nested).toEqual({ keep: 1 }); expect(original.extras.nested).toEqual({ keep: 2 });
  });
  it('splits overnight rules, preserves other days and applies hidden values', () => {
    const props = scheduleProps(scheduleFields());
    const rule = { ...newScheduleRule(props, 'rule'), start: '21:30', end: '08:00', days: ['monday'] as const };
    const days = buildScheduleDays([{ ...rule, days: [...rule.days] }], props);
    expect(days.monday).toEqual([{ from: '21:30', to: '24:00', data: expect.objectContaining({ rule_id: 'rule', rule_days: 'monday', start_time: '21:30', end_time: '08:00', enabled: false }) }]);
    expect(days.tuesday).toEqual([{ from: '00:00', to: '08:00', data: expect.objectContaining({ rule_id: 'rule', enabled: false }) }]);
    expect(days.wednesday).toEqual([]);
    expect(buildScheduleDays([{ ...rule, days: ['sunday'], end: '00:00' }], props).monday).toEqual([]);
    expect(scheduleUpdatePayload({ id: 'thermostat', days: {} }, [{ ...rule, days: [...rule.days] }], props)).toEqual({ type: 'schedule/update', schedule_id: 'thermostat', ...days });
  });
  it('reads real top-level schedule/list days and writes all seven top-level schedule/update days with metadata', () => {
    const props = scheduleProps();
    const rule = { ...newScheduleRule(props, 'rule'), days: ['monday'] as const };
    const days = buildScheduleDays([{ ...rule, days: [...rule.days] }], props);
    const parsed = parseHassSchedule({ id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', ...days });
    expect(parsed.hasUnsupportedBlocks).toBe(false);
    expect(parsed.schedule).toMatchObject({ id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', days });
    expect(extractScheduleRules(parsed.schedule!, props)).toEqual([expect.objectContaining({ id: 'rule', label: 'Activity', days: ['monday'] })]);
    const payload = scheduleUpdatePayload(parsed.schedule!, [{ ...rule, days: [...rule.days] }], props);
    expect(payload).toEqual({ type: 'schedule/update', schedule_id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', ...days });
    expect(Object.keys(payload)).toEqual(['type', 'schedule_id', 'name', 'icon', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
    expect(payload).not.toHaveProperty('days');
    expect(Object.values(payload).filter(Array.isArray)).toHaveLength(7);
    expect(parseHassSchedule({ id: 'thermostat', name: 'Thermostat', icon: 'mdi:thermometer', days }).schedule).toEqual(parsed.schedule);
    expect(scheduleUpdatePayload({ id: 'thermostat', days: {} }, [], props)).toEqual({ type: 'schedule/update', schedule_id: 'thermostat', sunday: [], monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] });
    expect(parseHassSchedule({ id: 'thermostat', ...days, funday: [] }).hasUnsupportedBlocks).toBe(true);
  });
  it('extracts once, clamps custom values and flags unsupported blocks/days', () => {
    const props = scheduleProps(scheduleFields());
    const rule = { ...newScheduleRule(props, 'rule'), start: '21:30', end: '08:00', days: ['sunday'] as const };
    const days = buildScheduleDays([{ ...rule, days: [...rule.days] }], props);
    days.sunday![0].data.temperature = 90;
    days.sunday!.push({ from: '12:00', to: '13:00', data: {}, extra: true } as never);
    const parsed = parseHassSchedule({ id: 'thermostat', days: { ...days, nonsense: [] } });
    expect(parsed.hasUnsupportedBlocks).toBe(true);
    expect(extractScheduleRules(parsed.schedule!, props)).toEqual([expect.objectContaining({ id: 'rule', start: '21:30', end: '08:00', days: ['sunday'], values: expect.objectContaining({ temperature: 30 }) })]);
    expect(parseHassSchedule({ id: 'thermostat', days: { monday: [] } }).hasUnsupportedBlocks).toBe(false);
  });
  it('reads rule_days strings and arrays and writes unique canonical comma-separated weekdays', () => {
    const props = scheduleProps();
    const rule = { ...newScheduleRule(props, 'rule'), days: ['saturday', 'monday', 'sunday', 'monday'] as const };
    const days = buildScheduleDays([{ ...rule, days: [...rule.days] }], props);
    expect(days.sunday[0].data.rule_days).toBe('sunday,monday,saturday');
    expect(days.monday[0].data.rule_days).toBe('sunday,monday,saturday');
    expect(days.monday).toHaveLength(1);
    expect(days.saturday[0].data.rule_days).toBe('sunday,monday,saturday');
    expect(extractScheduleRules({ id: 'thermostat', days }, props)[0].days).toEqual(['sunday', 'monday', 'saturday']);
    for (const value of [' saturday, sunday, monday, saturday ', ['saturday', 'sunday', 'monday', 'saturday']]) {
      const data = { rule_id: 'rule', label: 'Activity', rule_days: value, start_time: '09:00', end_time: '17:00' };
      const parsed = parseHassSchedule({ id: 'thermostat', sunday: [{ from: '09:00', to: '17:00', data }], monday: [{ from: '09:00', to: '17:00', data }], saturday: [{ from: '09:00', to: '17:00', data }] });
      expect(extractScheduleRules(parsed.schedule!, props)).toEqual([expect.objectContaining({ id: 'rule', days: ['sunday', 'monday', 'saturday'] })]);
    }
  });
  it('finds weekday and overnight overlaps, not adjacent times or the same rule', () => {
    const props = scheduleProps();
    const a = { ...newScheduleRule(props, 'a'), days: ['monday'] as const, start: '21:00', end: '08:00' };
    const b = { ...newScheduleRule(props, 'b'), days: ['tuesday'] as const, start: '07:00', end: '09:00' };
    expect(detectScheduleConflicts([{ ...a, days: [...a.days] }, { ...b, days: [...b.days] }], props)).toEqual([{ ruleId: 'a', otherRuleId: 'b', day: 'tuesday' }]);
    expect(detectScheduleConflicts([{ ...a, days: [...a.days] }, { ...b, days: [...b.days], start: '08:00' }], props)).toEqual([]);
    expect(detectScheduleConflicts([{ ...a, days: ['monday', 'tuesday'] }], props)).toEqual([]);
  });
  it('formats days, times and matching summary templates, including option labels', () => {
    const props = scheduleProps(scheduleFields());
    props.summary = [{ when: { field: 'mode', notEquals: 'manual' }, template: '{mode:label}: {temperature}°' }, { when: { field: 'mode', equals: 'manual' }, template: '{speed:label}' }];
    const rule = newScheduleRule(props, 'rule');
    expect(formatScheduleDays(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'])).toBe('Every day');
    expect(formatScheduleDays(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])).toBe('Weekdays');
    expect(formatScheduleDays(['sunday', 'saturday'])).toBe('Weekends');
    expect(formatScheduleDays(['thursday', 'sunday', 'tuesday'])).toBe('Sun, Tue, Thu');
    expect(formatScheduleTime('21:30')).toBe('9:30 PM');
    expect(formatScheduleTime('00:00')).toBe('12:00 AM');
    expect(formatScheduleSummary(rule, props)).toBe('Automatic: 20°');
    expect(isFieldVisible(props.fields[4], rule.values)).toBe(false);
    rule.values.mode = 'manual'; rule.values.speed = 'high';
    expect(isFieldVisible(props.fields[4], rule.values)).toBe(true);
    expect(formatScheduleSummary(rule, props)).toBe('High');
  });
});
