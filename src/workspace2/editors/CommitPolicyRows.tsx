import { useState } from 'react';
import type { EditorPath } from '../../composition-editor';
import { replaceAt, valueAt } from '../../composition-editor';
import type { CommitPolicy, ContinuousActionSlot } from '../../shared/composition/continuous-commit';
import type { FollowPolicy } from '../../shared/composition/continuous-follow';
import { transitionField } from '../../shared/composition/commit-fade';
import { useRows, schemaAt } from '../rows';
import { useWorkspaceData } from '../pickers/WorkspaceData';
import { collectActionCalls, commitChecksForCalls, type CommitCallLike } from '../commit-checks';
import { commitSummary, commitTarget, recommendedCommit, recommendedFade, type CommitTarget } from '../commit-presets';
import { ActionRow } from './ActionEditor';
import { LabeledRow, TextInput } from './controls';
import { ChoiceRow, SegmentRow } from '../SegmentRow';

const fieldPath = (path: EditorPath) => path.join('/');
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const actionCall = (value: unknown): value is CommitCallLike & { type?: string } => object(value) && (value.type === 'call-service' || (typeof value.domain === 'string' && typeof value.service === 'string'));
function fadeAction(action: CommitCallLike, value: number): CommitCallLike {
  const data = object(action.data) && action.data.type === 'object' && object(action.data.fields) ? action.data : undefined;
  const fields = object(data?.fields) ? { ...data.fields } : {};
  if (value > 0) fields.transition = { type: 'literal', value };
  else delete fields.transition;
  const next = { ...action };
  if (Object.keys(fields).length) next.data = { type: 'object', ...data, fields };
  else delete next.data;
  return next;
}
export function CommitPolicyRows({ path, site, target, locked = false, range, stoppers = [], zero = false }: {
  path: EditorPath; site: 'swipe' | 'dial' | 'slider'; target?: CommitTarget; locked?: boolean; range?: { min: number; max: number; step: number }; stoppers?: readonly { id: string; label?: string }[]; zero?: boolean;
}) {
  const { document, onChange } = useRows();
  const { house } = useWorkspaceData();
  const parent = valueAt(document, path) as Record<string, unknown> | undefined;
  const commitPath = site === 'swipe' ? [...path, 'commit'] : [...path, 'props', 'commit'];
  const props = site === 'swipe' ? parent : object(parent?.props) ? parent.props : undefined;
  const policy = props?.commit as CommitPolicy | undefined;
  const follow = props?.follow as FollowPolicy | undefined;
  const call = site === 'swipe' ? props?.action : parent?.action;
  const action = actionCall(call) ? call : undefined;
  const entity = action?.target?.entity_id?.value;
  const ids = Array.isArray(entity) ? entity.filter((id): id is string => typeof id === 'string') : typeof entity === 'string' ? [entity] : [];
  const state = ids.map(id => house?.states?.get(id)).find(Boolean);
  const facts = { deviceClass: state?.deviceClass, percentageStep: state?.percentageStep, entityIds: ids, group: Array.isArray(state?.attributes?.entity_id) || action?.target?.area_id !== undefined };
  const kind = target === 'dial' && action?.domain === 'climate' ? 'climate' : target ?? (site === 'dial' && action?.domain !== 'climate' ? 'dial' : commitTarget(action?.domain, action?.service, facts));
  const [custom, setCustom] = useState(false);
  const [customFade, setCustomFade] = useState(false);
  const transition = transitionField(action);
  const literalTransition = transition.present ? transition.literal : undefined;
  const suggested = recommendedFade(kind, policy);
  const matched = transition.present && literalTransition !== undefined && literalTransition === suggested;
  const actionPath = [...path, 'action'];
  const write = (next: CommitPolicy) => {
    const updated = replaceAt(document, commitPath, next);
    const fade = recommendedFade(kind, next);
    onChange(matched && action && fade !== undefined ? replaceAt(updated, actionPath, fadeAction(action, fade)) : updated);
  };
  const fade = (value: number) => { if (value <= 0) setCustomFade(false); if (action && (!transition.present || transition.literal !== undefined)) onChange(replaceAt(document, actionPath, fadeAction(action, value))); };
  const mode = !policy || policy === 'release' ? 'release' : policy.mode;
  const preset = recommendedCommit(kind, site);
  const normal = preset && preset !== 'release' && preset.mode === 'live' ? preset.intervalMs : 300;
  const normalPolicy: Extract<CommitPolicy, { mode: 'live' }> = preset && preset !== 'release' && preset.mode === 'live' ? preset : { mode: 'live', intervalMs: normal };
  const pace = mode === 'live' && policy && policy !== 'release' && policy.mode === 'live' ? policy.intervalMs === normal && policy.minDelta === normalPolicy.minDelta ? 'normal' : policy.intervalMs === 1000 && policy.minDelta === Math.max(range?.step ?? 1, (range ? range.max - range.min : 100) * .1) ? 'gentle' : policy.intervalMs === 150 ? 'fast' : 'custom' : 'normal';
  const dragCalls = [
    ...collectActionCalls(action),
    ...collectActionCalls(parent?.onDragChange),
    ...(site === 'dial' && Array.isArray(props?.stoppers) ? (props.stoppers as { action?: unknown }[]).flatMap(stopper => collectActionCalls(stopper?.action)) : []),
  ];
  const checks = commitChecksForCalls({ policy, calls: dragCalls, range, house, target: kind });
  if (follow?.mode && follow.mode !== 'none') {
    const ignored = [parent?.onDragChange, parent?.onRelease].filter(slot => object(slot) && slot.type !== 'none').length;
    return ignored ? <div className="w2-commit"><p className="w2-caption">{ignored} {ignored === 1 ? 'action is' : 'actions are'} ignored while linked.</p></div> : null;
  }
  const fadeChoice = !transition.present || literalTransition !== undefined && literalTransition <= 0 ? 'off' : matched ? 'matched' : 'custom';
  const showFade = (kind === 'light' || kind === 'group') && action?.domain === 'light' && action.service === 'turn_on';
  return <div className="w2-commit" data-testid="commit-policy" onClick={event => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!customFade && transition.present && literalTransition === 0 && button?.textContent === 'Off' && button.closest('[role="group"]')?.getAttribute('aria-label') === 'Fade') fade(0);
  }}>
    <SegmentRow label="Sends" value={mode} choices={[{ value: 'release', label: 'When Released' }, { value: 'live', label: 'While Dragging', ...(locked ? { unavailable: 'Temperature commands only send when released.' } : {}) }, { value: 'settle', label: 'When Paused', ...(locked ? { unavailable: 'Temperature commands only send when released.' } : {}) }]}
      onPick={next => { if (locked && next !== 'release') return; write(next === 'release' ? 'release' : next === 'settle' ? { mode: 'settle', quietMs: 800 } : normalPolicy); }}/>
    {locked && <p className="w2-caption">Temperature commands only send when released.</p>}
    {mode === 'live' && policy && policy !== 'release' && policy.mode === 'live' && <>
      <SegmentRow label="Pace" value={custom ? 'custom' : pace} choices={[{ value: 'gentle', label: 'Gentle' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }, { value: 'custom', label: 'Custom…' }]}
        onPick={next => { setCustom(next === 'custom'); if (next === 'custom') return; write(next === 'gentle' ? { mode: 'live', intervalMs: 1000, minDelta: Math.max(range?.step ?? 1, (range ? range.max - range.min : 100) * .1) } : next === 'fast' ? { mode: 'live', intervalMs: 150 } : normalPolicy); }}/>
      {(custom || pace === 'custom') && <>
        <LabeledRow label="Interval"><TextInput number label="Interval" min={100} max={2000} step={50} value={String(policy.intervalMs)} onCommit={value => value && write({ ...policy, intervalMs: Number(value) })}/></LabeledRow>
        <LabeledRow label="Minimum Change"><TextInput number label="Minimum Change" min={range?.step ?? 1} max={range ? range.max - range.min : 100} step={range?.step ?? 1} value={String(policy.minDelta ?? '')} onCommit={value => { const { minDelta: _old, ...rest } = policy; void _old; write(value ? { ...rest, minDelta: Number(value) } : rest); }}/></LabeledRow>
        {site === 'swipe' && <label className="w2-switch-row"><span>Only at Detents</span><input type="checkbox" role="switch" aria-label="Only at Detents" checked={policy.every === 'detent'} onChange={event => write({ ...policy, every: event.target.checked ? 'detent' : 'step' })}/></label>}
      </>}
    </>}
    {mode === 'settle' && policy && policy !== 'release' && policy.mode === 'settle' && <LabeledRow label="Wait"><TextInput number label="Wait" min={150} max={3000} step={50} value={String(policy.quietMs)} onCommit={value => value && write({ ...policy, quietMs: Number(value) })}/></LabeledRow>}
    {showFade && (transition.present && literalTransition === undefined ? <p className="w2-caption">Fade is set by an expression.</p> : <>
      <SegmentRow label="Fade" value={customFade ? 'custom' : fadeChoice} choices={[{ value: 'off', label: 'Off' }, { value: 'matched', label: suggested === undefined ? 'Matched' : `Matched (${suggested}s)` }, { value: 'custom', label: 'Custom…' }]}
        onPick={next => { setCustomFade(next === 'custom'); if (next === 'off') fade(0); else if (next === 'matched' && suggested !== undefined) fade(suggested); }}/>
      {(customFade || fadeChoice === 'custom') && <LabeledRow label="Fade Seconds"><TextInput number label="Fade Seconds" min={0} max={5} step={0.1} value={String(literalTransition ?? '')} onCommit={value => { if (value !== '') fade(Number(value)); }}/></LabeledRow>}
    </>)}
    <p className="w2-caption" data-testid="commit-summary">{commitSummary(policy, zero, literalTransition)}</p>
    {checks.map(check => <p key={check.id} className="w2-caption" role={check.tone === 'error' ? 'alert' : 'note'} data-tone={check.tone}>{check.text}</p>)}
    <EventRow path={[...path, 'onDragChange']} label="While Dragging" disabled={mode === 'release'} stoppers={site === 'dial' ? stoppers : []}/>
    <EventRow path={[...path, 'onRelease']} label="When Released" stoppers={site === 'dial' ? stoppers : []}/>
  </div>;
}

function EventRow({ path, label, disabled = false, stoppers }: { path: EditorPath; label: string; disabled?: boolean; stoppers: readonly { id: string; label?: string }[] }) {
  const { document, onChange } = useRows();
  const [open, setOpen] = useState(false);
  const slot = valueAt(document, path) as ContinuousActionSlot | undefined;
  const put = (value: unknown) => onChange(replaceAt(document, path, value));
  const local = slot?.type === 'set-local' ? slot : undefined;
  const field = local ? document.localState?.find(item => item.id === local.stateId) : undefined;
  const type = slot?.type ?? 'none';
  const fixedValueFor = (targetField: typeof field): { type: 'number'; value: number } | { type: 'boolean'; value: boolean } | { type: 'string'; value: string } => {
    if (targetField?.type === 'boolean') return { type: 'boolean', value: targetField.initial };
    if (targetField?.type === 'choice') return { type: 'string', value: targetField.initial };
    if (targetField?.type === 'string') return { type: 'string', value: targetField.initial };
    return { type: 'number', value: targetField?.type === 'number' ? targetField.initial : 0 };
  };
  const defaultValueFor = (targetField: typeof field) =>
    !targetField || targetField.type === 'number'
      ? { type: 'control' as const, ...(stoppers.length ? { stopper: stoppers[0].id } : {}) }
      : fixedValueFor(targetField);
  const choose = (next: string) => {
    if (next === 'none') { const parent = valueAt(document, path.slice(0, -1)) as Record<string, unknown>; const { [String(path.at(-1))]: _old, ...rest } = parent; void _old; onChange(replaceAt(document, path.slice(0, -1), rest)); }
    else if (next === 'set-local') { const picked = document.localState?.find(item => item.type === 'number') ?? document.localState?.[0]; put({ type: 'set-local', stateId: picked?.id ?? '', value: defaultValueFor(picked) }); }
    else if (next === 'call-service') put({ type: 'call-service', domain: 'light', service: 'turn_on' });
    else put({ type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: { type: 'call-service', domain: 'light', service: 'turn_on' } }], otherwise: { type: 'none' } });
  };
  return <section className="w2-commit-event" data-field-path={fieldPath(path)}>
    <button type="button" className="w2-add-row" aria-expanded={open} onClick={() => setOpen(!open)}><span className="w2-row-label">{label}</span><span className="w2-summary">{type === 'none' ? 'None' : type === 'set-local' ? 'Set Local' : type === 'call-service' ? 'Call Service' : 'By Rule'}</span></button>
    {open && <>
      <ChoiceRow label="Action" value={type} options={[{ value: 'none', label: 'Nothing' }, { value: 'set-local', label: 'Set Local' }, { value: 'call-service', label: 'Call Service', ...(disabled ? { unavailable: 'Choose While Dragging or When Paused to call a service while dragging.' } : {}) }, { value: 'conditional', label: 'By Rule' }]} onChange={choose}/>
      {disabled && <p className="w2-caption">Choose While Dragging or When Paused to call a service while dragging.</p>}
      {local && <>
        <ChoiceRow label="State" value={local.stateId} options={(document.localState ?? []).map(item => ({ value: item.id, label: item.id }))} onChange={id => put({ ...local, stateId: id, value: defaultValueFor(document.localState?.find(item => item.id === id)) })}/>
        {(!field || field.type === 'number') && <ChoiceRow label="Value" value={local.value.type === 'control' ? 'control' : 'fixed'} options={[{ value: 'control', label: "The Control's Value" }, { value: 'fixed', label: 'Fixed value' }]} onChange={value => put({ ...local, value: value === 'control' ? { type: 'control', ...(stoppers.length ? { stopper: stoppers[0].id } : {}) } : fixedValueFor(field) })}/>}
        {local.value.type === 'number' && <LabeledRow label="Fixed value"><TextInput number label="Fixed value" value={String(local.value.value)} onCommit={value => value && put({ ...local, value: { type: 'number', value: Number(value) } })}/></LabeledRow>}
        {local.value.type === 'boolean' && <ChoiceRow label="Fixed value" value={local.value.value ? 'true' : 'false'} options={[{ value: 'true', label: 'True' }, { value: 'false', label: 'False' }]} onChange={value => put({ ...local, value: { type: 'boolean', value: value === 'true' } })}/>}
        {local.value.type === 'string' && field?.type === 'choice' && <ChoiceRow label="Fixed value" value={local.value.value} options={field.options.map(option => ({ value: option.id, label: option.label }))} onChange={value => put({ ...local, value: { type: 'string', value } })}/>}
        {local.value.type === 'string' && field?.type !== 'choice' && <LabeledRow label="Fixed value"><TextInput label="Fixed value" value={local.value.value} onCommit={value => put({ ...local, value: { type: 'string', value } })}/></LabeledRow>}
        {stoppers.length > 0 && local.value.type === 'control' && <ChoiceRow label="Stopper" value={local.value.stopper ?? ''} options={stoppers.map(item => ({ value: item.id, label: item.label ?? item.id }))} onChange={id => put({ ...local, value: { type: 'control', stopper: id } })}/>}
      </>}
      {slot && slot.type !== 'set-local' && <ActionRow label="Action" path={path} schema={schemaAt(document, path)} optional={false} itemName={label}/>}
    </>}
  </section>;
}
