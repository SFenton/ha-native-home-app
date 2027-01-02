import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CalendarDays, ChevronRight, Minus, Plus, Trash2 } from 'lucide-react';
import type { ScheduleEditorNode as ScheduleNode } from '../../shared/composition/schema';
import type { ScheduleEditorField, ScheduleEditorProps, ScheduleWeekday } from '../../shared/composition/schedule-editor';
import { scheduleTimePattern, scheduleWeekdays } from '../../shared/composition/schedule-editor';
import { detectScheduleConflicts, extractScheduleRules, formatScheduleDays, formatScheduleSummary, formatScheduleTime, isFieldVisible, newScheduleRule, parseHassSchedule, parseScheduleRuleDays, scheduleUpdatePayload, type GenericScheduleRule, type HassSchedule } from '../../shared/composition/schedule-rules';
import { useRender } from '../render-context';
import { useEntity, useSimulate } from './device-shared';
import { DropdownRow } from './PullDownMenu';
import { Glyph } from './shared';
import './schedule-editor.css';
import { scheduleAutoEnableBlocker } from '../../shared/composition/schedule-editor';
import { buildJsonSchedule, copyScheduleDays, jsonScheduleRules, parseJsonSchedule } from '../../shared/composition/schedule-rules';
import { readStructured } from '../../shared/composition/structured-read';
import WeekdaySelect from '../controls/WeekdaySelect';

const memory = new WeakMap<object, Map<string, GenericScheduleRule[]>>();
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const scheduleFrom = (value: unknown, id: string): HassSchedule | undefined => {
  if (Array.isArray(value)) {
    const found = value.find(item => record(item) && item.id === id);
    return found ? parseHassSchedule(found).schedule : undefined;
  }
  if (record(value)) {
    if (value.id !== undefined && value.id !== id) return undefined;
    if (typeof value.id === 'string' || record(value.days) || Object.keys(value).some(key => scheduleWeekdays.includes(key as ScheduleWeekday))) return parseHassSchedule({ ...value, id }).schedule;
    return parseHassSchedule({ id, days: value }).schedule;
  }
  return undefined;
};
function fixture(entity: ReturnType<typeof useEntity>, props: ScheduleEditorProps): HassSchedule | undefined {
  const attrs = entity?.attributes;
  if (!attrs) return undefined;
  const raw = attrs.activities ?? attrs.schedule_blocks ?? attrs.schedule ?? attrs.days;
  if (Array.isArray(raw) && raw.some(item => record(item) && ('id' in item || 'rule_id' in item) && ('days' in item || 'rule_days' in item))) {
    const list = raw.filter(item => record(item) && typeof (item.rule_id ?? item.id) === 'string' && (Array.isArray(item.rule_days ?? item.days) || typeof (item.rule_days ?? item.days) === 'string'));
    if (list.length) return { id: props.scheduleId ?? '', days: Object.fromEntries(scheduleWeekdays.map(day => [day, list.filter(item => record(item) && parseScheduleRuleDays(item.rule_days ?? item.days).includes(day)).flatMap(item => {
      if (!record(item)) return [];
      return [{ from: String(item.start ?? item.start_time ?? ''), to: String(item.end ?? item.end_time ?? ''), data: { ...item, rule_id: item.rule_id ?? item.id, rule_days: item.rule_days ?? item.days, start_time: item.start_time ?? item.start, end_time: item.end_time ?? item.end } }];
    })])) };
  }
  if (Array.isArray(raw)) return scheduleFrom(raw, props.scheduleId ?? '');
  return scheduleFrom(raw, props.scheduleId ?? '');
}
const idOf = () => `rule-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
const sort = (rules: GenericScheduleRule[]) => [...rules].sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label));
const fixtureUnsupported = (entity: ReturnType<typeof useEntity>, id: string): boolean => {
  const raw = entity?.attributes?.activities ?? entity?.attributes?.schedule_blocks ?? entity?.attributes?.schedule ?? entity?.attributes?.days;
  if (Array.isArray(raw)) return raw.some(item => record(item) && item.id === id && (record(item.days) || Object.keys(item).some(key => scheduleWeekdays.includes(key as ScheduleWeekday))) && parseHassSchedule(item).hasUnsupportedBlocks);
  if (!record(raw)) return false;
  if (record(raw.days) || typeof raw.id === 'string') return parseHassSchedule(raw.id === undefined ? { ...raw, id } : raw).hasUnsupportedBlocks;
  if (Object.keys(raw).some(key => scheduleWeekdays.includes(key as ScheduleWeekday))) return parseHassSchedule({ ...raw, id: raw.id ?? id }).hasUnsupportedBlocks;
  return false;
};
function Dial({ field, value, change }: { field: Extract<ScheduleEditorField, { kind: 'number' }>; value: number; change: (value: number) => void }) {
  const ref = useRef<SVGSVGElement>(null), dragging = useRef(false);
  const fraction = Math.max(0, Math.min(1, (value - field.min) / (field.max - field.min)));
  const angle = 140 + fraction * 260, radians = angle * Math.PI / 180;
  const point = (at: number, radius = 37) => { const rad = at * Math.PI / 180; return [50 + radius * Math.cos(rad), 50 + radius * Math.sin(rad)]; };
  const arc = (start: number, end: number, radius = 37) => { const a = point(start, radius), b = point(end, radius); return `M${a[0]},${a[1]} A${radius},${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${b[0]},${b[1]}`; };
  const select = (event: PointerEvent<SVGSVGElement>) => {
    const rect = ref.current?.getBoundingClientRect(); if (!rect) return;
    const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2;
    if (!x && !y) return;
    let degrees = Math.atan2(y, x) * 180 / Math.PI; if (degrees < 0) degrees += 360;
    let relative = (degrees - 140 + 360) % 360; if (relative > 260) relative = relative > 310 ? 0 : 260;
    const raw = field.min + relative / 260 * (field.max - field.min);
    change(Math.max(field.min, Math.min(field.max, Number((field.min + Math.round((raw - field.min) / field.step) * field.step).toFixed(8)))));
  };
  const marker = point(angle);
  return <div className="se-dial" style={{ '--se-dial': field.color ?? '#0a84ff' } as CSSProperties}>
    <svg ref={ref} viewBox="0 0 100 100" role="slider" aria-label={field.label} aria-valuemin={field.min} aria-valuemax={field.max} aria-valuenow={value} tabIndex={0}
      onPointerDown={event => { dragging.current = true; event.currentTarget.setPointerCapture?.(event.pointerId); select(event); }} onPointerMove={event => { if (dragging.current) select(event); }} onPointerUp={() => { dragging.current = false; }}
      onKeyDown={event => { if (['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Home', 'End'].includes(event.key)) { event.preventDefault(); change(event.key === 'Home' ? field.min : event.key === 'End' ? field.max : Math.max(field.min, Math.min(field.max, value + (['ArrowUp', 'ArrowRight'].includes(event.key) ? field.step : -field.step)))); } }}>
      <path d={arc(140, 400)} className="se-dial-track"/>
      {field.trails?.map((trail, index) => <path key={index} d={arc(140 + (trail.from - field.min) / (field.max - field.min) * 260, 140 + (trail.to - field.min) / (field.max - field.min) * 260)} stroke={trail.color} className="se-dial-trail"/>)}
      <path d={arc(140, Math.max(140.01, angle))} className="se-dial-value"/>
      <circle cx={marker[0]} cy={marker[1]} r="4" className="se-dial-knob"/>
    </svg>
    <span className="se-dial-reading"><strong>{value}</strong>{field.unit && <small>{field.unit}</small>}</span>
    <span className="se-dial-label">{field.label}</span>
  </div>;
}
function Field({ field, rule, change }: { field: ScheduleEditorField; rule: GenericScheduleRule; change: (key: string, value: string | number | boolean) => void }) {
  const value = rule.values[field.key] ?? field.defaultValue;
  if (field.kind === 'number' && field.style === 'dial') return <Dial field={field} value={Number(value)} change={next => change(field.key, next)}/>;
  if (field.kind === 'choice' && field.style === 'grid') return <div className="se-choice"><span>{field.label}</span><div className="se-choices">{field.options.map((option, index) =>
    <button key={index} type="button" aria-pressed={value === option.value} onClick={() => change(field.key, option.value)}>{option.icon && <Glyph symbol={option.icon}/>}<span>{option.label}</span></button>)}</div></div>;
  if (field.kind === 'choice') {
    const current = field.options.find(item => item.value === value);
    return <DropdownRow title={field.label} value={current?.label ?? field.label}
      selected={current !== undefined ? String(current.value) : undefined}
      options={field.options.map(option => ({ value: String(option.value), label: option.label }))}
      onSelect={next => { const option = field.options.find(item => String(item.value) === next); if (option) change(field.key, option.value); }}/>;
  }
  return <label className="se-row"><span>{field.kind === 'boolean' && field.icon && <Glyph symbol={field.icon}/>} {field.label}</span>
    {field.kind === 'number' ? <span className="se-stepper"><button type="button" aria-label={`Decrease ${field.label}`} onClick={() => change(field.key, Math.max(field.min, Number(value) - field.step))}><Minus size={15}/></button><output>{String(value)}{field.unit ? ` ${field.unit}` : ''}</output><button type="button" aria-label={`Increase ${field.label}`} onClick={() => change(field.key, Math.min(field.max, Number(value) + field.step))}><Plus size={15}/></button></span>
      : field.kind === 'boolean' ? <button type="button" role="switch" aria-label={field.label} aria-checked={Boolean(value)} className="se-switch" onClick={() => change(field.key, !value)}><span/></button>
        : <input aria-label={field.label} value={String(value)} placeholder={field.placeholder} maxLength={field.maxLength ?? 200} onChange={event => change(field.key, event.target.value)}/>}
  </label>;
}
const problems = (rule: GenericScheduleRule, all: GenericScheduleRule[], props: ScheduleEditorProps): string[] => {
  const errors: string[] = [];
  if (props.entryNames !== false && !rule.label.trim()) errors.push(props.labels.nameRequiredError ?? 'Enter a name.');
  if (!rule.days.length) errors.push(props.labels.daysRequiredError ?? 'Choose at least one day.');
  if ((props.timeMode ?? 'range') === 'range' && (!scheduleTimePattern.test(rule.start) || !scheduleTimePattern.test(rule.end))) errors.push('Enter valid start and end times.');
  if ((props.timeMode ?? 'range') === 'range' && props.storage !== 'json' && rule.start === rule.end && scheduleTimePattern.test(rule.start)) errors.push('Start and end times must differ.');
  if ((props.timeMode ?? 'range') === 'point' && !scheduleTimePattern.test(rule.time ?? rule.start)) errors.push('Enter a valid time.');
  if (props.maxEntries && all.filter(item => item.id !== rule.id).length + 1 > props.maxEntries) errors.push('Too many entries.');
  if (props.maxEntriesPerDay && rule.days.some(day => all.filter(item => item.id !== rule.id && item.days.includes(day)).length + 1 > props.maxEntriesPerDay!)) errors.push('Too many entries for a day.');
  if (detectScheduleConflicts([...all.filter(item => item.id !== rule.id), rule], props).some(item => item.ruleId === rule.id || item.otherRuleId === rule.id)) errors.push(props.labels.overlapError ?? 'This activity overlaps another scheduled activity.');
  return errors;
};

export function ScheduleEditorNode({ node }: { node: ScheduleNode }) {
  const { mode, store, ask, scheduleRequest, env, run, dispatch } = useRender();
  const simulate = useSimulate();
  const entity = useEntity(node.props.scheduleEntityId);
  const enabled = useEntity(node.props.enabledEntityId);
  const blocker = useEntity(scheduleAutoEnableBlocker(node.props));
  const [editing, setEditing] = useState<GenericScheduleRule | undefined>();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(Boolean(scheduleRequest));
  const [unsupported, setUnsupported] = useState(false);
  const [liveSchedule, setLiveSchedule] = useState<HassSchedule | undefined>();
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [copy, setCopy] = useState<{ source: GenericScheduleRule[]; targets: ScheduleWeekday[] }>();
  const pending = useRef<{ document: ReturnType<typeof buildJsonSchedule>; next: GenericScheduleRule[]; timer?: ReturnType<typeof setTimeout>; dispatched: boolean; converged: boolean } | undefined>(undefined);
  const props = node.props, key = props.scheduleId ?? node.id;
  const jsonRead = props.json ? readStructured(props.json.value, env) : undefined;
  const jsonBaseline = useRef<string | undefined>(undefined);
  if (jsonRead?.status === 'value' && jsonBaseline.current === undefined) jsonBaseline.current = JSON.stringify(jsonRead.value);
  const parsedJson = props.json && jsonRead?.status === 'value' ? parseJsonSchedule(jsonRead.value, props.timeMode ?? 'range') : undefined;
  useEffect(() => {
    if (!pending.current || !parsedJson || parsedJson.readOnly) return;
    if (JSON.stringify(parsedJson.document) !== JSON.stringify(pending.current.document)) return;
    pending.current.converged = true; finishPending();
  }, [jsonRead?.status, jsonRead?.status === 'value' ? JSON.stringify(jsonRead.value) : '', parsedJson]);
  useEffect(() => () => { if (pending.current?.timer) clearTimeout(pending.current.timer); }, []);
  let stores = memory.get(store);
  if (!stores) { stores = new Map(); memory.set(store, stores); }
  const held = stores;
  function finishPending() {
    if (!pending.current?.dispatched || !pending.current.converged) return;
    if (pending.current.timer) clearTimeout(pending.current.timer);
    jsonBaseline.current = JSON.stringify(jsonRead?.status === 'value' ? jsonRead.value : null);
    held.set(key, pending.current.next); held.set(`${key}:json`, []);
    pending.current = undefined; setSaving(false); setEditing(undefined); setError(undefined); setVersion(value => value + 1);
  }
  const fixtureSchedule = fixture(entity, props);
  const signature = fixtureSchedule ? JSON.stringify(fixtureSchedule) : '';
  const signatureKey = `${key}:fixture`;
  if (fixtureSchedule && held.get(signatureKey) as unknown !== signature) {
    held.set(signatureKey, signature as unknown as GenericScheduleRule[]);
    held.set(key, extractScheduleRules(fixtureSchedule, props));
  }
  if (!held.has(key)) held.set(key, []);
  if (parsedJson && !parsedJson.readOnly && !held.has(`${key}:json`)) { held.set(key, jsonScheduleRules(parsedJson.document)); held.set(`${key}:json`, []); }
  useEffect(() => {
    if (!parsedJson || parsedJson.readOnly || editing || pending.current || jsonRead?.status !== 'value') return;
    const signature = JSON.stringify(jsonRead.value);
    if (jsonBaseline.current === signature && held.has(`${key}:json`)) return;
    jsonBaseline.current = signature; held.set(key, jsonScheduleRules(parsedJson.document)); held.set(`${key}:json`, []); setVersion(value => value + 1);
  }, [jsonRead?.status, jsonRead?.status === 'value' ? JSON.stringify(jsonRead.value) : '', editing, key]);
  const rules = held.get(key)!;
  const commit = (next: GenericScheduleRule[]) => {
    if (rules.length === 0 && next.length > 0 && blocker?.state !== 'on' && enabled?.state !== 'on' && props.enabledEntityId) simulate(props.enabledEntityId, 'turn_on');
    if (rules.length > 0 && next.length === 0 && enabled?.state !== 'off' && props.enabledEntityId) simulate(props.enabledEntityId, 'turn_off');
    held.set(key, sort(next)); setVersion(value => value + 1);
  };
  useEffect(() => {
    if (!scheduleRequest) return;
    let active = true;
    setLoading(true);
    Promise.resolve().then(() => scheduleRequest({ type: 'schedule/list' })).then(result => {
      const response = record(result) && 'result' in result ? result.result : result;
      const schedule = scheduleFrom(response, key);
      const raw = Array.isArray(response) ? response.find(item => record(item) && item.id === key) : response;
      if (active && schedule) { setLiveSchedule(schedule); setUnsupported(parseHassSchedule(raw).hasUnsupportedBlocks); held.set(key, extractScheduleRules(schedule, props)); setVersion(value => value + 1); }
    }).catch(() => { if (active) setError('Could not load the schedule.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scheduleRequest, key]);
  const attrs = entity?.attributes;
  const readonly = parsedJson?.readOnly || unsupported || fixtureUnsupported(entity, key) || attrs?.read_only === true || attrs?.readonly === true || attrs?.editable === false
    || Boolean(fixtureSchedule && fixtureSchedule.days && Object.values(fixtureSchedule.days).some(blocks => blocks.some(block => !block.data.rule_id || !record(block.data))));
  const active = entity?.state === 'on' && typeof attrs?.rule_id === 'string' ? attrs.rule_id : undefined;
  const persist = async (next: GenericScheduleRule[]) => {
    if (props.json) {
      if (saving || readonly) return;
      if (jsonRead?.status !== 'value' || JSON.stringify(jsonRead.value) !== jsonBaseline.current) { setError(props.labels.staleError ?? 'This schedule changed. Review it and try again.'); return; }
      const document = buildJsonSchedule(next, props, parsedJson?.document);
      pending.current = { document, next, dispatched: false, converged: false }; setSaving(true); setError(undefined);
      pending.current.timer = setTimeout(() => { if (!pending.current) return; pending.current = undefined; setSaving(false); setError('Could not save the schedule.'); if (parsedJson) held.set(key, jsonScheduleRules(parsedJson.document)); }, 15_000);
      if (mode === 'use') {
        const value = props.json.format === 'string' ? JSON.stringify(document) : document as never;
        try {
          if (dispatch) await new Promise<boolean>(resolve => dispatch(props.json!.saveAction, value, undefined, undefined, resolve)).then(ok => { if (!ok) throw new Error('failed'); });
          else await run(props.json.saveAction, value);
        } catch { if (pending.current?.timer) clearTimeout(pending.current.timer); pending.current = undefined; setSaving(false); setError('Could not save the schedule.'); if (parsedJson) held.set(key, jsonScheduleRules(parsedJson.document)); return; }
      }
      if (pending.current) { pending.current.dispatched = true; finishPending(); }
      return;
    }
    const payload = scheduleUpdatePayload(liveSchedule ?? fixtureSchedule ?? { id: key, days: {} }, next, props);
    if (scheduleRequest) {
      try { await scheduleRequest(payload); } catch { setError('Could not save the schedule.'); return; }
    }
    commit(next); setEditing(undefined); setError(undefined);
  };
  const save = async () => { if (!editing || problems(editing, rules, props).length || readonly) return; await persist(sort([...rules.filter(rule => rule.id !== editing.id), editing])); };
  const remove = async () => {
    if (!editing || readonly) return;
    const next = rules.filter(rule => rule.id !== editing.id);
    if (props.json) { await persist(next); setConfirm(false); return; }
    if (scheduleRequest) {
      try { await scheduleRequest(scheduleUpdatePayload(liveSchedule ?? fixtureSchedule ?? { id: key, days: {} }, next, props)); } catch { setError('Could not delete the activity.'); return; }
    }
    commit(next); setEditing(undefined); setConfirm(false); setError(undefined);
  };
  const open = (rule: GenericScheduleRule) => { if (mode === 'use') { if (jsonRead?.status === 'value') jsonBaseline.current = JSON.stringify(jsonRead.value); setEditing({ ...rule, days: [...rule.days], values: { ...rule.values } }); setConfirm(false); } };
  const visible = props.fields.filter(field => editing && isFieldVisible(field, editing.values));
  const errors = editing ? problems(editing, rules, props) : [];
  const change = (field: string, value: string | number | boolean) => setEditing(old => old ? { ...old, values: { ...old.values, [field]: value } } : old);
  const toggle = (day: ScheduleWeekday) => setEditing(old => old ? { ...old, days: old.days.includes(day) ? old.days.filter(value => value !== day) : scheduleWeekdays.filter(value => value === day || old.days.includes(value)) } : old);
  const copyNow = async () => {
    if (!copy || !props.copyToDays || !copy.targets.length) return;
    const next = copyScheduleDays(rules, copy.source, copy.targets, props.copyToDays.existing, idOf);
    const conflicts = detectScheduleConflicts(next, props);
    if (conflicts.length || props.maxEntries && next.length > props.maxEntries || props.maxEntriesPerDay && scheduleWeekdays.some(day => next.filter(rule => rule.days.includes(day)).length > props.maxEntriesPerDay!)) { setError(props.labels.overlapError ?? 'These entries overlap or exceed the schedule limit.'); return; }
    await persist(next); setCopy(undefined);
  };
  const picker = copy && <div role="dialog" aria-label="Copy to Days" className="se-confirm"><WeekdaySelect value={copy.targets} change={targets => setCopy({ ...copy, targets: targets as ScheduleWeekday[] })}/><button type="button" onClick={() => setCopy(undefined)}>Cancel</button><button type="button" disabled={!copy.targets.length || saving} onClick={() => void copyNow()}>{props.labels.copyConfirm ?? 'Copy'}</button></div>;
  const fieldGroups: { field: ScheduleEditorField; dial: boolean }[] = visible.map(field => ({ field, dial: field.kind === 'number' && field.style === 'dial' }));
  const groups: { field: ScheduleEditorField; dial: boolean }[][] = [];
  for (const entry of fieldGroups) {
    if (entry.dial && groups.at(-1)?.[0].dial) groups.at(-1)!.push(entry); else groups.push([entry]);
  }
  if (editing) {
    const trimmed = editing.label.trim();
    const fits = Boolean(trimmed) && trimmed.length <= 28;
    const deleteTitle = fits ? `Delete ${trimmed}?` : `${props.labels.deleteConfirm}?`;
    const deleteMessage = !fits && trimmed ? trimmed : '';
    return <div className="se-editor" data-testid="schedule-editor.editor">
    <header><button type="button" onClick={() => setEditing(undefined)}>Cancel</button><strong>{rules.some(rule => rule.id === editing.id) ? props.labels.editTitle : props.labels.newTitle}</strong><button type="button" data-testid="schedule-editor.save" disabled={Boolean(errors.length) || readonly || saving} onClick={save}>Save</button></header>
    {saving && <p className="se-message" role="status">Saving…</p>}
    {props.entryNames !== false && <label className="se-row"><span>{props.labels.nameLabel}</span><input aria-label={props.labels.nameLabel} value={editing.label} onChange={event => setEditing({ ...editing, label: event.target.value })}/></label>}
    <div className="se-days" aria-label="Days">{scheduleWeekdays.map((day, index) => <button key={day} type="button" aria-label={day} aria-pressed={editing.days.includes(day)} onClick={() => toggle(day)}>{weekdays[index]}</button>)}</div>
    {props.timeMode !== 'none' && <div className="se-times" data-testid="schedule-editor.times">
      <label className="se-row"><span>{props.timeMode === 'point' ? 'Time' : 'Start'}</span><input type="time" aria-label={props.timeMode === 'point' ? 'Time' : 'Start'} value={props.timeMode === 'point' ? editing.time ?? editing.start : editing.start} onChange={event => setEditing({ ...editing, start: event.target.value, ...(props.timeMode === 'point' ? { time: event.target.value } : {}) })}/></label>
      {(props.timeMode ?? 'range') === 'range' && <label className="se-row"><span>End</span><input type="time" aria-label="End" value={editing.end} onChange={event => setEditing({ ...editing, end: event.target.value })}/></label>}
    </div>}
    {props.entryEnabled && <label className="se-row"><span>{props.entryEnabled.label}</span><input type="checkbox" checked={editing.enabled ?? props.entryEnabled.defaultValue} onChange={event => setEditing({ ...editing, enabled: event.target.checked })}/></label>}
    {props.copyToDays && <button type="button" onClick={() => setCopy({ source: [editing], targets: [] })}>{props.copyToDays.label}</button>}
    <div className="se-fields">{groups.map((group, index) => group[0].dial ? <div className="se-dials" key={index}>{group.map(({ field }) => <Field key={field.key} field={field} rule={editing} change={change}/>)}</div> : <Field key={group[0].field.key} field={group[0].field} rule={editing} change={change}/>)}</div>
    {errors.map(text => <p className="se-error" role="alert" key={text}>{text}</p>)}
    {error && <p className="se-error" role="alert">{error}</p>}
    {picker}
    {rules.some(rule => rule.id === editing.id) && !readonly && <div className="sh-pill-row"><button type="button" className="sh-primary-button sh-destructive" data-testid="schedule-editor.delete" onClick={() => { if (ask) ask({ title: deleteTitle, message: deleteMessage, confirmLabel: props.labels.deleteConfirm, cancelLabel: 'Cancel', destructive: true }, () => { void remove(); }); else setConfirm(true); }}><Trash2 size={18} aria-hidden="true"/><span>{props.labels.deleteConfirm}</span></button></div>}
    {confirm && <div className="se-confirm" role="alertdialog" aria-label={deleteTitle}><p>{deleteTitle}</p>{deleteMessage && <p>{deleteMessage}</p>}<button type="button" onClick={() => setConfirm(false)}>Cancel</button><button type="button" onClick={() => { void remove(); }}>{props.labels.deleteConfirm}</button></div>}
  </div>;
  }
  const ruleButton = (rule: GenericScheduleRule) => <button type="button" key={rule.id} className={`se-activity${active === rule.id ? ' se-active' : ''}`} data-testid="schedule-editor.rule" aria-label={rule.label} onClick={() => open(rule)}>
      <span className="se-activity-icon">{props.itemIcon ? <Glyph symbol={props.itemIcon}/> : <CalendarDays size={22}/>}</span>
      <span className="se-activity-copy"><strong>{rule.label}</strong><span>{formatScheduleDays(rule.days)} · {props.timeMode === 'none' ? '' : props.timeMode === 'point' ? formatScheduleTime(rule.time ?? rule.start) : `${formatScheduleTime(rule.start)}–${formatScheduleTime(rule.end)}`}</span>
      {formatScheduleSummary(rule, props) && <small>{formatScheduleSummary(rule, props)}{active === rule.id ? ` • ${props.labels.activeSuffix}` : ''}</small>}
      {!formatScheduleSummary(rule, props) && active === rule.id && <small>{props.labels.activeSuffix}</small>}</span><ChevronRight size={18}/></button>;
  return <div className="se-list" data-testid="schedule-editor.list" data-version={version}>
    {saving && <p className="se-message" role="status">Saving…</p>}
    {loading ? <p className="se-message" role="status">{props.labels.loading}</p> : error ? <p className="se-error" role="alert">{error}</p> : !rules.length ? <p className="se-message">{props.labels.empty}</p> : props.grouping === 'weekday' ? scheduleWeekdays.map(day => <section key={day} aria-label={day}><header>{day[0].toUpperCase() + day.slice(1)}{props.copyToDays && <button type="button" disabled={!rules.some(rule => rule.days.includes(day))} aria-label={`Copy ${day} to Days`} onClick={() => setCopy({ source: rules.filter(rule => rule.days.includes(day)), targets: [] })}>{props.copyToDays.label}</button>}</header>{rules.filter(rule => rule.days.includes(day)).map(ruleButton)}</section>) : rules.map(ruleButton)}
    {picker}
    {readonly && <p className="se-message">{props.labels.readOnly}</p>}
    {!readonly && <div className="sh-pill-row"><button type="button" data-testid="schedule-editor.add" className="sh-primary-button" disabled={loading} onClick={() => open(newScheduleRule(props, idOf()))}><Plus size={18} aria-hidden="true"/><span>{props.labels.add}</span></button></div>}
    {enabled?.state && blocker?.state && <span className="se-hidden" aria-hidden="true">{enabled.state}:{blocker.state}</span>}
  </div>;
}
