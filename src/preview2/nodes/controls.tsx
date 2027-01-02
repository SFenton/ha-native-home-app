import { useEffect, useId, useState, type CSSProperties } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import {
  isClimateMenusControlNode, isClimateToggleControlNode, type CallService,
  type LegacyBoundControlNode,
} from '../../shared/composition/schema';
import type { PlayerAction } from '../../shared/composition/stream';
import type { Json } from '../../shared/types';
import { evaluateOperand, evaluatePredicate, finiteNumber, formatNumber, scalarText, textOf } from '../evaluate';
import { optionsFromList } from '../../shared/composition/bound-control';
import { useIsSelected } from '../selection-store';
import { useRender } from '../render-context';
import { DropdownRow } from './PullDownMenu';
import { Glyph, GlyphByName, rgb, useEnabled, useFill, useOperand, type NodeOf } from './shared';
import { ClimateMenusRow, ClimateToggleRow } from './climate';
import { hasContinuousCall, useContinuousCommit } from '../continuous';
import { holdMsFor } from '../../shared/composition/continuous-commit';
import { useRef } from 'react';
import { useContinuousFollow, useFollowLane } from '../continuous-follow';
import type { FollowLaneDispatch } from '../../shared/composition/continuous-follow';
import { ColorPicker, HoldButton, TextSubmit, ClockInput } from '../controls/BoundInputs';
import { gridValue } from '../../shared/composition/number-grid';
import { readStructured } from '../../shared/composition/structured-read';
import { useHoldRepeat } from '../controls/useHoldRepeat';
import { onGroundInk } from '../../shared/composition/fill-css';

/** `bound-control`: a toggle, stepper, slider, choice or button bound to a call-service action. */
export function BoundControlNode({ node }: { node: NodeOf<'bound-control'> }) {
  if (isClimateToggleControlNode(node)) return <ClimateToggleRow title={node.title} sourceId={node.binding.sourceId} icon={node.icon.name} props={node.props}/>;
  if (isClimateMenusControlNode(node)) return <ClimateMenusRow title={node.title} sourceId={node.binding.sourceId} icon={node.icon.name} props={node.props}/>;
  return <GenericBoundControlNode node={node}/>;
}

function GenericBoundControlNode({ node }: { node: LegacyBoundControlNode }) {
  const { env, mode, run, dispatch, scope, store, optimistic } = useRender();
  const { props } = node;
  const enabled = useEnabled(node.enabledWhen, `${node.id}/enabled`);
  // The row's own parts (`sh.bound-row-parts@1`): a subtitle, a glyph tint, metrics, a hint and a failure caption.
  const subtitle = useOperand(props.subtitle, '', `${node.id}/subtitle`).text;
  const tint = rgb(useFill(props.glyph, 'glyph', `${node.id}/glyph`));
  const failing = useIsSelected(store, `node:${node.id}`) && mode === 'edit' && Boolean(props.failureText);
  const hintId = useId();
  type ControlAction = NonNullable<LegacyBoundControlNode['action']>;
  const send = (call: ControlAction | undefined, control?: Json) => { if (mode === 'use' && enabled && call) run(call, control, scope); };
  const sendAsync = async (call: ControlAction | undefined, control?: Json): Promise<boolean> => {
    if (mode !== 'use' || !enabled || !call) return false;
    if (dispatch) return new Promise<boolean>(resolve => dispatch(call, control, scope, undefined, resolve));
    return (await run(call, control, scope)) !== false;
  };
  const number = props.value ? finiteNumber(textOrValue(evaluateOperand(props.value, env))) : undefined;
  const range = props.range ?? { min: 0, max: 100, step: 5 };
  const links = useContinuousFollow();
  const effective = props.follow && props.follow.display !== 'own' && links ? links.aggregate(node.id, number) : number;
  const following = Boolean(props.follow && props.follow.mode !== 'none');
  const driving = useRef(false);
  const slider = useContinuousCommit({ site: node.id, live: effective, suppressed: () => following, config: { policy: props.commit ?? 'release', ...range, holdMs: holdMsFor(node.action?.type === 'call-service' ? node.action : undefined), hasAction: Boolean(node.action), hasDragCall: hasContinuousCall(node.onDragChange), hasZeroAction: false }, slots: node,
    execute: (value, _use, _values, done) => { if (node.action && dispatch) dispatch(node.action, value, scope, undefined, done); else { if (node.action) send(node.action, value); done?.(true); } } });
  const drag = useRef<number | undefined>(undefined);
  const unavailable = props.value && effective === undefined && (props.kind === 'slider' || props.kind === 'stepper') ? evaluateOperand(props.value, env).status !== 'value' || !props.follow || props.follow.display === 'own' : false;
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
  const tile = props.surface === 'tile';
  const key = props.surface === 'key';
  const [keyFailed, setKeyFailed] = useState(false);
  useEffect(() => { if (!keyFailed) return; const timer = setTimeout(() => setKeyFailed(false), 4000); return () => clearTimeout(timer); }, [keyFailed]);
  const toggleState = props.isOn ? evaluatePredicate(props.isOn, env) : 'unknown';
  const on = toggleState === 'yes';
  const definite = (value: unknown): boolean => Boolean(value && typeof value === 'object' && (('type' in value && value.type === 'count') || Object.values(value).some(definite)));
  const keyDisabled = !enabled || (props.kind === 'toggle' && toggleState === 'unknown' && !definite(props.isOn));
  const fireKey = (call: ControlAction | undefined, control?: Json) => { if (!key) return sendAsync(call, control); return sendAsync(call, control).then(ok => { setKeyFailed(!ok); return ok; }); };
  const press = useHoldRepeat(props.holdRepeat, () => fireKey(node.action), keyDisabled || props.kind !== 'button');
  const keyPress = (event: React.MouseEvent<HTMLButtonElement>) => { if (event.detail === 0 || !props.holdRepeat) { const call = props.kind === 'toggle' ? on ? node.offAction : node.onAction : node.action; if (key) void fireKey(call, props.kind === 'toggle' ? !on : undefined); else send(call); } };
  const pressHandlers = props.holdRepeat && props.kind === 'button' ? { onPointerDown: press.start, onPointerUp: press.release, onPointerCancel: press.stop, onPointerLeave: press.stop, onBlur: press.stop } : {};
  const frame = (control: React.JSX.Element) => <div className={`sh-control sh-control-${props.surface ?? 'row'}`} data-kind={props.kind} data-state={unavailable ? 'unavailable' : undefined}
    data-metrics={props.metrics} data-tile={tile ? '' : undefined} style={tint ? { '--glyph': tint } as CSSProperties : undefined}
    data-disabled={enabled ? undefined : ''} aria-disabled={enabled ? undefined : true} inert={enabled ? undefined : true}>
    {node.icon && <span className="sh-row-glyph"><Glyph symbol={node.icon} size={20}/></span>}
    {props.kind !== 'text-submit' && (subtitle ? <span className="sh-row-copy"><span className="sh-row-primary">{node.title}</span><span className="sh-row-secondary">{subtitle}</span></span> : <span className="sh-row-primary">{node.title}</span>)}
    {unavailable ? <span className="sh-row-value">{props.unavailableText}</span> : control}{caption}
  </div>;
  switch (props.kind) {
    case 'toggle': {
      if (key) {
        const fill = on ? props.key?.activeFill : undefined;
        const ink = fill ? onGroundInk(fill, 'sheet')?.primary : undefined;
        return <button type="button" className="sh-control sh-control-key" data-kind="toggle" data-size={props.key?.size ?? 'regular'} data-on={on ? '' : undefined} data-failed={keyFailed || optimistic?.isFailed(node.id) ? '' : undefined} role={props.key?.activeLabel ? undefined : 'switch'} aria-checked={props.key?.activeLabel ? undefined : on} aria-label={on && props.key?.activeLabel ? props.key.activeLabel : node.title} disabled={keyDisabled} style={fill ? { '--key-fill': rgb(fill), '--key-ink': ink } as CSSProperties : undefined} onClick={keyPress}><Glyph symbol={on && props.key?.activeIcon ? props.key.activeIcon : node.icon!} size={props.key?.size === 'compact' ? 18 : 24}/></button>;
      }
      if (tile) return <button type="button" className="sh-control sh-control-tile sh-player-tile" data-kind="toggle" role="switch" aria-checked={on} disabled={!enabled} onClick={() => send(on ? node.offAction : node.onAction, !on)}>{node.icon && <Glyph symbol={node.icon} size={24}/>}<span>{node.title}</span>{subtitle && <small>{subtitle}</small>}</button>;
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
    case 'button': return key ? <button type="button" className="sh-control sh-control-key" data-kind="button" data-size={props.key?.size ?? 'regular'} data-failed={keyFailed || optimistic?.isFailed(node.id) ? '' : undefined} aria-label={node.title} disabled={keyDisabled} {...pressHandlers} onClick={event => { if (event.detail === 0 || !props.holdRepeat) keyPress(event); }}><Glyph symbol={node.icon!} size={props.key?.size === 'compact' ? 18 : 24}/></button> : tile ? <button type="button" className="sh-control sh-control-tile sh-player-tile" data-kind="button" disabled={!enabled} {...pressHandlers} onClick={event => { if (event.detail === 0 || !props.holdRepeat) keyPress(event); }}>{node.icon && <Glyph symbol={node.icon} size={24}/>}<span>{node.title}</span>{subtitle && <small>{subtitle}</small>}</button> : props.holdRepeat ? <HoldButton label={node.title} disabled={!enabled} fire={() => sendAsync(node.action)} handlers={pressHandlers}/> : frame(<button type="button" className="sh-mini-button" onClick={() => send(node.action)}>{node.title}</button>);
    case 'text-submit': return frame(props.input ? <TextSubmit config={props.input} label={node.title} value={textOrValue(evaluateOperand(props.value ?? { type: 'literal', value: '' }, env))} disabled={!enabled} send={value => sendAsync(node.action, value)}/> : <span/>);
    case 'time-picker': case 'date-picker': {
      const limit = (key: 'min' | 'max') => props.limits?.[key] ? scalarText(textOrValue(evaluateOperand(props.limits[key]!, env)) ?? null) : undefined;
      return frame(<ClockInput kind={props.kind === 'time-picker' ? 'time' : 'date'} value={props.value ? textOrValue(evaluateOperand(props.value, env)) : undefined} disabled={!enabled} min={limit('min')} max={limit('max')} quietMs={props.commit && typeof props.commit === 'object' && props.commit.mode === 'settle' ? props.commit.quietMs : 600} send={value => sendAsync(node.action, value)}/>);
    }
    case 'color-picker': {
      const available = props.color?.channels.some(channel => {
        const ids = channel.value.type === 'source' ? [channel.value.sourceId] : channel.value.type === 'read' && channel.value.from.type === 'source' ? [channel.value.from.sourceId] : [];
        return ids.length > 0 && ids.every(id => { const value = env.readRaw?.(id); return value?.status === 'value' && typeof value.value === 'string' && value.value !== 'unavailable' && value.value !== 'unknown'; });
      });
      return frame(props.color ? <ColorPicker config={props.color} disabled={!enabled || !available} activeMode={props.color.activeMode ? scalarText(textOrValue(evaluateOperand(props.color.activeMode, env)) ?? null) : undefined} values={Object.fromEntries(props.color.channels.flatMap(channel => { const read = channel.mode === 'kelvin' ? evaluateOperand(channel.value, env) : readStructured(channel.value, env); return read.status === 'value' ? [[channel.mode, read.value]] : []; }))} quietMs={props.commit && typeof props.commit === 'object' && props.commit.mode === 'settle' ? props.commit.quietMs : 250} send={(mode, value) => send(props.color?.channels.find(channel => channel.mode === mode)?.action, value)}/> : <span/>);
    }
    case 'stepper': {
      const step = props.range?.step ?? 1, min = props.range?.min ?? -Infinity, max = props.range?.max ?? Infinity, now = number ?? 0;
      const label = formatValue(props.format, number);
      return frame(<span className="sh-stepper">
        <button type="button" aria-label={`Decrease ${node.title}`} disabled={now <= min} onClick={() => send(node.action, gridValue({ min, max, step }, Math.max(0, Math.round((now - min) / step) - 1)))}><Minus size={16}/></button>
        <output>{label}</output>
        <button type="button" aria-label={`Increase ${node.title}`} disabled={now >= max} onClick={() => send(node.action, gridValue({ min, max, step }, Math.min(Math.round((max - min) / step), Math.round((now - min) / step) + 1)))}><Plus size={16}/></button>
      </span>);
    }
    case 'slider': {
      const current = shown ?? range.min;
      const label = props.format ? formatValue(props.format, current) : `${Math.round(current)}%`;
      const pct = range.max > range.min ? Math.max(0, Math.min(100, ((current - range.min) / (range.max - range.min)) * 100)) : 0;
      return frame(<>
        <output className="sh-row-value">{label}</output>
        {props.ticks && <span className="sh-row-value">{props.ticks.labels?.map(label => <span key={label.value}>{label.label} </span>)}</span>}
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
      const count = from && read ? read.length : (props.options ?? []).length;
      const asDropdown = props.face === 'dropdown' || (props.face !== 'segmented' && count > 4);
      if (asDropdown) {
        const items = from && read
          ? read.map(option => ({ value: option.value, label: option.label }))
          : (props.options ?? []).map(option => ({ value: option.id, label: option.label }));
        const selected = from && read
          ? (current?.status === 'value' ? scalarText(current.value) : undefined)
          : (props.options ?? []).find(option => evaluatePredicate(option.selectedWhen, env) === 'yes')?.id;
        const selectedItem = items.find(option => option.value === selected);
        const valueUnavailable = from && read ? current?.status !== 'value' : selectedItem === undefined && (props.options ?? []).some(option => evaluatePredicate(option.selectedWhen, env) === 'unknown');
        return <DropdownRow title={node.title} subtitle={subtitle || undefined}
          glyph={node.icon ? <Glyph symbol={node.icon} size={20}/> : undefined}
          value={selectedItem?.label ?? (valueUnavailable ? props.unavailableText : '–')}
          valueUnavailable={valueUnavailable || !selectedItem}
          options={items} selected={selectedItem?.value}
          onSelect={next => {
            if (from && read) send(from.action, next);
            else {
              const chosen = (props.options ?? []).find(option => option.id === next);
              if (chosen) send(chosen.action, chosen.id);
            }
          }}
          disabled={!enabled} unavailable={unavailable} hint={hint} caption={caption}
          dataKind="choice" dataOptions={read ? 'read' : 'authored'}
          style={tint ? { '--glyph': tint } as CSSProperties : undefined}/>;
      }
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
    const selected = def.options.find(option => option.id === text);
    return <DropdownRow title={node.title} value={selected?.label ?? text} selected={selected?.id}
      options={def.options.map(option => ({ value: option.id, label: option.label }))}
      onSelect={next => write({ type: 'string', value: next })} dataKind={node.props.kind}/>;
  } else if (def.type === 'choice') {
    control = <span className="sh-segments" role="radiogroup" aria-label={node.title}>
      {def.options.map(option => option.symbol
        // A symbol segment (`sh.choice-icons@1`): the symbol is drawn, the label is the accessible name, the hint is what a pointer or VoiceOver says after it.
        ? <button key={option.id} type="button" role="radio" className="sh-segment-icon" aria-checked={text === option.id} aria-label={option.label} title={option.hint}
          onClick={() => write({ type: 'string', value: option.id })}><GlyphByName name={option.symbol.name} size={18}/></button>
        : <button key={option.id} type="button" role="radio" aria-checked={text === option.id} title={option.hint} onClick={() => write({ type: 'string', value: option.id })}>{option.label}</button>)}
    </span>;
  } else control = <input className="sh-field" aria-label={node.title} type="text" placeholder={node.props.placeholder} maxLength={def.type === 'string' ? def.maxLength : undefined} value={text}
    onChange={event => write({ type: 'string', value: event.currentTarget.value })}/>;
  return <div className="sh-control sh-control-row" data-kind={node.props.kind}><span className="sh-row-primary">{node.title}</span>{control}</div>;
}
