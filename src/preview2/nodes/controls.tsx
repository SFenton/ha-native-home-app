import { useId, type CSSProperties } from 'react';
import { Check, ChevronsUpDown, Minus, Plus } from 'lucide-react';
import {
  isClimateMenusControlNode, isClimateToggleControlNode, isHumidifierBooleanControlNode, isHumidifierChoiceControlNode, isHumidifierTimerControlNode, type CallService, type HumidifierBooleanControlNode,
  type LegacyBoundControlNode,
} from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import { evaluateOperand, evaluatePredicate, finiteNumber, formatNumber, scalarText, textOf } from '../evaluate';
import { optionsFromList } from '../../shared/composition/bound-control';
import { useIsSelected } from '../selection-store';
import { useRender } from '../render-context';
import { PullDownMenu } from './PullDownMenu';
import { Switch, UseButton, useDevice, useSharedPreview } from './device-shared';
import { Glyph, GlyphByName, rgb, useEnabled, useFill, useOperand, type NodeOf } from './shared';
import { DeviceChoice, HumidifierTimer } from './panels/rooms';
import { ClimateMenusRow, ClimateToggleRow } from './climate';
import { hasContinuousCall, useContinuousCommit } from '../continuous';
import { holdMsFor } from '../../shared/composition/continuous-commit';
import { useRef } from 'react';
import { useContinuousFollow, useFollowLane } from '../continuous-follow';
import type { FollowLaneDispatch } from '../../shared/composition/continuous-follow';

function HumidifierBooleanToggleNode({ node }: { node: HumidifierBooleanControlNode }) {
  const { binding, props } = node, command = binding.command;
  const device = useDevice(binding.sourceId);
  const livePower = device.flag('powerOn');
  const [powerOn, setPowerOn] = useSharedPreview(`humidifier:${binding.sourceId}:power`, livePower);
  const liveDisplay = device.get<boolean>('displayOn') === true;
  const [displayOn, setDisplayOn] = useSharedPreview(`humidifier:${binding.sourceId}:display`, liveDisplay);
  const fault = device.text('fault');
  const sharedFault = props.faultFeedback === 'shared';
  const faultMessage = fault === 'tank' ? props.labels.tankFault
    : fault === 'water' ? props.labels.waterFault : undefined;
  const status = device.phase === 'loading' ? props.labels.loading
    : device.phase === 'unavailable' ? props.labels.unavailable
      : undefined;
  const message = status ?? (!sharedFault ? faultMessage : undefined);
  const powerCapsule = command === 'power' && props.presentation?.type === 'capsule';
  if (command === 'display' && device.phase === 'ready' && !powerOn) return null;
  if (powerCapsule) {
    const label = status ?? (powerOn ? props.labels.off : props.labels.on)!;
    const enabled = device.phase === 'ready' && (powerOn || fault === undefined);
    return <div className="sh-device sh-device-power" data-projection={binding.projection} data-command={command}>
      <UseButton className="sh-device-power-capsule" label={label} disabled={!enabled} onPress={() => setPowerOn(!powerOn)}>
        <Glyph symbol={{ name: 'power' }} size={18}/><span>{label}</span>
      </UseButton>
      {message && <p className="sh-device-footnote" role="status">{message}</p>}
    </div>;
  }
  // The entity snapshot has the master state, but not the loaded activity rules that authorize a toggle.
  const scheduling = command === 'scheduling';
  const on = scheduling ? device.flag('schedulingOn') : command === 'power' ? powerOn : displayOn;
  const enabled = !scheduling && device.phase === 'ready' && (command === 'power'
    ? powerOn || fault === undefined
    : powerOn && device.text('mode') !== 'Sleep' && fault === undefined && device.get<boolean>('displayOn') !== undefined);
  const unavailable = command !== 'power' && device.phase === 'ready' && !enabled ? props.labels.unavailable : undefined;
  const change = command === 'power' ? setPowerOn : command === 'display' ? setDisplayOn : undefined;
  const line = message ?? unavailable;
  return <div className="sh-control sh-control-row" data-projection={binding.projection} data-command={command}
    role="group" aria-label={node.title} data-disabled={enabled ? undefined : ''}>
    {node.icon && <span className="sh-row-glyph"><Glyph symbol={node.icon} size={20}/></span>}
    <span className="sh-row-primary">{node.title}</span>
    <Switch on={on} label={node.title} disabled={!enabled} onChange={change}/>
    {line && <span className="sh-row-value">{line}</span>}
  </div>;
}

/** `bound-control`: a toggle, stepper, slider, choice or button bound to a call-service action. */
export function BoundControlNode({ node }: { node: NodeOf<'bound-control'> }) {
  if (isClimateToggleControlNode(node)) return <ClimateToggleRow title={node.title} sourceId={node.binding.sourceId} icon={node.icon.name} props={node.props}/>;
  if (isClimateMenusControlNode(node)) return <ClimateMenusRow title={node.title} sourceId={node.binding.sourceId} icon={node.icon.name} props={node.props}/>;
  if (isHumidifierBooleanControlNode(node)) return <HumidifierBooleanToggleNode node={node}/>;
  if (isHumidifierChoiceControlNode(node)) return <DeviceChoice node={node}/>;
  if (isHumidifierTimerControlNode(node)) return <HumidifierTimer node={node}/>;
  return <GenericBoundControlNode node={node}/>;
}

function GenericBoundControlNode({ node }: { node: LegacyBoundControlNode }) {
  const { env, mode, run, dispatch, scope, store } = useRender();
  const { props } = node;
  const enabled = useEnabled(node.enabledWhen, `${node.id}/enabled`);
  // The row's own parts (`sh.bound-row-parts@1`): a subtitle, a glyph tint, metrics, a hint and a failure caption.
  const subtitle = useOperand(props.subtitle, '', `${node.id}/subtitle`).text;
  const tint = rgb(useFill(props.glyph, 'glyph', `${node.id}/glyph`));
  const failing = useIsSelected(store, `node:${node.id}`) && mode === 'edit' && Boolean(props.failureText);
  const hintId = useId();
  const send = (call: CallService | undefined, control?: Json) => { if (mode === 'use' && enabled && call) run(call, control, scope); };
  const number = props.value ? finiteNumber(textOrValue(evaluateOperand(props.value, env))) : undefined;
  const range = props.range ?? { min: 0, max: 100, step: 5 };
  const links = useContinuousFollow();
  const effective = props.follow && props.follow.display !== 'own' && links ? links.aggregate(node.id, number) : number;
  const following = Boolean(props.follow && props.follow.mode !== 'none');
  const driving = useRef(false);
  const slider = useContinuousCommit({ site: node.id, live: effective, suppressed: () => following, config: { policy: props.commit ?? 'release', ...range, holdMs: holdMsFor(node.action), hasAction: Boolean(node.action), hasDragCall: hasContinuousCall(node.onDragChange), hasZeroAction: false }, slots: node,
    execute: (value, _use, _values, done) => { if (node.action && dispatch) dispatch(node.action, value, scope, undefined, done); else { if (node.action) send(node.action, value); done?.(true); } } });
  const drag = useRef<number | undefined>(undefined);
  const unavailable = props.value && effective === undefined ? evaluateOperand(props.value, env).status !== 'value' || !props.follow || props.follow.display === 'own' : false;
  const followPreview = links?.getPreview(node.id);
  const shown = followPreview ?? slider.shown;
  const handle = { range, displayed: () => links?.getPreview(node.id) ?? slider.displayedNow(), isHolding: () => slider.isHoldingNow(), participates: () => enabled && !unavailable && effective !== undefined, isDragging: () => drag.current !== undefined || slider.isDraggingNow(),
    feed: (input: FollowLaneDispatch['input']) => {
      if (input.type === 'begin') slider.begin(input.value);
      else if (input.type === 'move') slider.move(input.value);
      else if (input.type === 'release') slider.release(input.value);
      else if (input.type === 'cancel') slider.cancel();
      else slider.step(input.value, undefined, input.from);
    }, setFollowPreview: () => {} };
  useFollowLane(node.id, handle, props.follow, props.kind === 'slider');
  const begin = (value: number) => { if (links && !links.beginDrag(node.id)) return false; driving.current = Boolean(props.follow && props.follow.mode !== 'none' && links?.beginFollow(node.id, value)); slider.begin(value); return true; };
  const move = (value: number) => { if (driving.current) links?.moveFollow(node.id, value); slider.move(value); };
  const release = (value: number) => { const drove = driving.current && links?.releaseFollow(node.id, value); slider.release(value); driving.current = false; if (!drove) links?.endDrag(node.id); };
  const cancel = () => { const drove = driving.current && links?.cancelFollow(node.id); slider.cancel(); driving.current = false; if (!drove) links?.endDrag(node.id); };
  const step = (value: number) => {
    if (links && !links.canBegin(node.id)) return;
    if (props.follow && props.follow.mode !== 'none') { links?.driveStep(node.id, value); return; }
    slider.step(value);
  };
  // VoiceOver reads the hint while the row can be used, and the unavailable text while it cannot.
  const hint = props.hint === undefined && props.face !== 'check' ? undefined : enabled ? props.hint : props.unavailableText;
  const caption = failing ? <span className="sh-control-failure" role="status" data-testid="failure-caption">{props.failureText}</span> : null;
  const frame = (control: React.JSX.Element) => <div className={`sh-control sh-control-${props.surface ?? 'row'}`} data-kind={props.kind} data-state={unavailable ? 'unavailable' : undefined}
    data-metrics={props.metrics} style={tint ? { '--glyph': tint } as CSSProperties : undefined}
    data-disabled={enabled ? undefined : ''} aria-disabled={enabled ? undefined : true} inert={enabled ? undefined : true}>
    {node.icon && <span className="sh-row-glyph"><Glyph symbol={node.icon} size={20}/></span>}
    {subtitle ? <span className="sh-row-copy"><span className="sh-row-primary">{node.title}</span><span className="sh-row-secondary">{subtitle}</span></span> : <span className="sh-row-primary">{node.title}</span>}
    {unavailable ? <span className="sh-row-value">{props.unavailableText}</span> : control}{caption}
  </div>;
  switch (props.kind) {
    case 'toggle': {
      const on = props.isOn ? evaluatePredicate(props.isOn, env) === 'yes' : false;
      // The check face (`sh.check-face@1`): the row is one checkbox, a circle in the leading slot and the title.
      if (props.face === 'check') return <div className="sh-control sh-control-row sh-control-check" data-kind="toggle" data-face="check" data-disabled={enabled ? undefined : ''} data-checked={on ? '' : undefined}
        style={{ '--check': props.checkTint === 'success' ? 'var(--ok)' : 'var(--action)' } as CSSProperties}>
        <button type="button" role="checkbox" aria-checked={on} aria-disabled={enabled ? undefined : true} aria-describedby={hint ? hintId : undefined} onClick={() => send(on ? node.offAction : node.onAction, !on)}>
          <span className="sh-check-circle" aria-hidden="true">{on && <Check size={16} strokeWidth={3}/>}</span><span className="sh-row-primary">{node.title}</span>
        </button>
        {hint && <span id={hintId} hidden>{hint}</span>}{caption}
      </div>;
      return frame(<>
        <button type="button" role="switch" aria-checked={on} aria-label={node.title} aria-describedby={hint ? hintId : undefined} className="sh-switch" onClick={() => send(on ? node.offAction : node.onAction, !on)}><span/></button>
        {hint && <span id={hintId} hidden>{hint}</span>}
      </>);
    }
    case 'button': return frame(<button type="button" className="sh-mini-button" onClick={() => send(node.action)}>{node.title}</button>);
    case 'stepper': {
      const step = props.range?.step ?? 1, min = props.range?.min ?? -Infinity, max = props.range?.max ?? Infinity, now = number ?? 0;
      const label = formatValue(props.format, number);
      return frame(<span className="sh-stepper">
        <button type="button" aria-label={`Decrease ${node.title}`} disabled={now <= min} onClick={() => send(node.action, Math.max(min, now - step))}><Minus size={16}/></button>
        <output>{label}</output>
        <button type="button" aria-label={`Increase ${node.title}`} disabled={now >= max} onClick={() => send(node.action, Math.min(max, now + step))}><Plus size={16}/></button>
      </span>);
    }
    case 'slider': {
      const current = shown ?? range.min;
      const label = props.format ? formatValue(props.format, current) : `${Math.round(current)}%`;
      const pct = range.max > range.min ? Math.max(0, Math.min(100, ((current - range.min) / (range.max - range.min)) * 100)) : 0;
      return frame(<>
        <output className="sh-row-value">{label}</output>
        <input type="range" aria-label={node.title} className="sh-slider sh-slider-track" min={range.min} max={range.max} step={range.step} style={{ '--pct': `${pct}%` } as CSSProperties}
          value={current} onPointerDown={() => { const start = shown ?? effective; if (start !== undefined && begin(start)) drag.current = start; }}
          onChange={event => { const value = Number(event.currentTarget.value); if (drag.current !== undefined) { drag.current = value; move(value); } else step(value); }}
          onPointerUp={() => { if (drag.current !== undefined) { const end = drag.current; drag.current = undefined; release(end); } }}
          onPointerCancel={() => { if (drag.current !== undefined) { drag.current = undefined; cancel(); } }}
          onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) { event.preventDefault(); const raw = event.key === 'Home' ? range.min : event.key === 'End' ? range.max : current + (['ArrowLeft', 'ArrowDown', 'PageDown'].includes(event.key) ? -1 : 1) * range.step * (event.key.startsWith('Page') ? 10 : 1); const value = event.key === 'Home' || event.key === 'End' || !(range.step > 0) ? Math.max(range.min, Math.min(range.max, raw)) : Math.max(range.min, Math.min(range.max, range.min + Math.round((raw - range.min) / range.step) * range.step)); step(value); } }}/>
      </>);
    }
    case 'choice': {
      // Options read from the entity's list (`sh.bound-options-read@1`); the authored ones stand in while that list gives fewer than two.
      const from = props.optionsFrom;
      const list = from ? env.read(from.from.sourceId, from.from.path) : undefined;
      const read = from && list?.status === 'value' ? optionsFromList(list.value, from.labels) : undefined;
      const current = from && read ? evaluateOperand(from.current, env) : undefined;
      return frame(<span className="sh-segments" role="radiogroup" aria-label={node.title} data-options={read ? 'read' : 'authored'}>
        {from && read ? read.map(option => <button key={option.value} type="button" role="radio" aria-checked={current?.status === 'value' && scalarText(current.value) === option.value}
          onClick={() => send(from.action, option.value)}>{option.label}</button>)
          : (props.options ?? []).map(option => {
            const selected = evaluatePredicate(option.selectedWhen, env) === 'yes';
            return <button key={option.id} type="button" role="radio" aria-checked={selected} onClick={() => send(option.action, option.id)}>{option.label}</button>;
          })}
      </span>);
    }
  }
}
const textOrValue = (result: ReturnType<typeof evaluateOperand>): Json | undefined => result.status === 'value' ? result.value : undefined;
function formatValue(format: string | undefined, value: number | undefined): string {
  if (value === undefined) return '';
  const text = formatNumber(value, 6);
  return format ? format.replace('{value}', text) : text;
}

/** `local-control`: a control bound to a scene value (`set-local`), never to the house. */
export function LocalControlNode({ node }: { node: NodeOf<'local-control'> }) {
  const { field, local, run, mode } = useRender();
  const def = field(node.props.stateId), current = local(node.props.stateId);
  if (!def || !current) return <div className="sh-control" data-state="unavailable"><span className="sh-row-primary">{node.title}</span><span className="sh-row-value">Unavailable</span></div>;
  const write = (value: { type: 'string'; value: string } | { type: 'boolean'; value: boolean } | { type: 'number'; value: number }) => {
    if (mode === 'use') run({ type: 'set-local', stateId: def.id, value });
  };
  const text = textOf({ status: 'value', value: current.value }, '');
  let control: React.JSX.Element;
  if (def.type === 'boolean') control = <button type="button" role="switch" aria-checked={current.value === true} aria-label={node.title} className="sh-switch" onClick={() => write({ type: 'boolean', value: current.value !== true })}><span/></button>;
  else if (def.type === 'number') {
    const now = typeof current.value === 'number' ? current.value : def.initial;
    control = <span className="sh-stepper">
      <button type="button" aria-label={`Decrease ${node.title}`} disabled={now - def.step < def.minimum} onClick={() => write({ type: 'number', value: now - def.step })}><Minus size={16}/></button>
      <output>{formatNumber(now, 6)}</output>
      <button type="button" aria-label={`Increase ${node.title}`} disabled={now + def.step > def.maximum} onClick={() => write({ type: 'number', value: now + def.step })}><Plus size={16}/></button>
    </span>;
  } else if (def.type === 'choice' && node.props.kind !== 'segmented-choice') {
    const current = def.options.find(option => option.id === text);
    control = <PullDownMenu title={node.title} className="sh-select sh-dv-pulldown" selected={current?.id} options={def.options.map(option => ({ value: option.id, label: option.label }))}
      onSelect={next => write({ type: 'string', value: next })}><span>{current?.label ?? text}</span><ChevronsUpDown size={14} aria-hidden="true"/></PullDownMenu>;
  } else if (def.type === 'choice') {
    control = <span className="sh-segments" role="radiogroup" aria-label={node.title}>
      {def.options.map(option => option.symbol
        // A symbol segment (`sh.choice-icons@1`): the symbol is drawn, the label is the accessible name, the hint is what a pointer or VoiceOver says after it.
        ? <button key={option.id} type="button" role="radio" className="sh-segment-icon" aria-checked={text === option.id} aria-label={option.label} title={option.hint}
          onClick={() => write({ type: 'string', value: option.id })}><GlyphByName name={option.symbol.name} size={18}/></button>
        : <button key={option.id} type="button" role="radio" aria-checked={text === option.id} title={option.hint} onClick={() => write({ type: 'string', value: option.id })}>{option.label}</button>)}
    </span>;
  } else control = <input className="sh-field" aria-label={node.title} placeholder={node.props.placeholder} maxLength={def.type === 'string' ? def.maxLength : undefined} value={text}
    onChange={event => write({ type: 'string', value: event.currentTarget.value })}/>;
  return <div className="sh-control sh-control-row" data-kind={node.props.kind}><span className="sh-row-primary">{node.title}</span>{control}</div>;
}
