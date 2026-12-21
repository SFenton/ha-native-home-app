import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { dialInkColor } from '../../shared/composition/ink-css';
import type { BedScope } from '../../shared/composition/bedroom';
import { isBedSideDialControlNode, isHumidifierDialControlNode } from '../../shared/composition/schema';
import { evaluateOperand, evaluatePredicate, resolveLook, resolveTextResult, roundHalfAwayFromZero, scalarText, type Environment } from '../../shared/composition/evaluator';
import type { Operand } from '../../shared/composition/expression';
import {
  adjustStopper, dialControlState, DIAL_CONTROL_SWEEP, moveStopper, nearestStopper, ringShare, snapToStep, stopBounds, tickValues,
  type DialControlInput, type DialControlStopper,
} from '../../shared/composition/dial-control-math';
import { useIsSelected } from '../selection-store';
import { useRender } from '../render-context';
import { useDevice } from './device-shared';
import { Glyph, useEnabled, useOperand, useSourceRead, type NodeOf, type SfSymbol } from './shared';
import { hasContinuousCall, useContinuousCommit } from '../continuous';
import { holdMsFor } from '../../shared/composition/continuous-commit';
import './dial-control.css';

// MARK: Dial control (`sh.dial-control@1`)

type DialNode = NodeOf<'dial-control'>;
type BedSideDialNode = Extract<DialNode, { binding: { projection: 'bed-side-target@1' } }>;
type HumidifierNumberDialNode = Extract<DialNode, { binding: { projection: 'humidifier-number@1' } }>;
type AuthoredDialNode = Exclude<DialNode, { binding: unknown }>;
type Props = AuthoredDialNode['props'];
type Stopper = Props['stoppers'][number];
export interface DialControlCommit {
  id: string;
  value: number;
  values: Record<string, number>;
}
export interface DialControlPresentation {
  enabled?: boolean;
  number?: (value: number, digits: number) => string;
  primaryText?: (value: number | null) => string | undefined;
  captionIcon?: SfSymbol;
  numeralEmphasis?: 'prominent';
}

/** The ring's drawn sizes in points: the app's page, sheet and grid-cell dials (`UKThermostatDial`). */
const SIZES = { page: 316, modal: 300, compact: 250 } as const;
/** The app's geometry in a 320 point square: ring radius 145, ring width 24, knob 24 with a 4 point rim, reading marker 18 with a 3 point rim. */
const UNIT = { radius: 145, ring: 24, knob: 12, rim: 4, marker: 9, markerRim: 3, tick: 2, stopLine: 3, stopPast: 8 } as const;

/** A number an operand gives, or `null` when it is unavailable, loading or not a number. */
function numberOf(operand: Operand | undefined, env: Environment): number | null {
  if (!operand) return null;
  const result = evaluateOperand(operand, env);
  if (result.status !== 'value') return null;
  const value = result.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}
/** A value as the middle writes it: the given decimals, never `-0`. */
const shownNumber = (value: number, digits: number) => (Math.round(value * 10 ** digits) / 10 ** digits + 0).toFixed(digits);

type BedTargetDialPreviewProps = {
  node: Pick<DialNode, 'id' | 'title' | 'layout'>;
  sourceId: string;
  size: BedSideDialNode['props']['size'];
  label: string;
  a11yLabel: string;
  scope: BedScope;
  unavailableText: string;
  failureText: string;
};
type Readable = ReturnType<typeof useSourceRead>;
const numberRead = (read: Readable): number | undefined =>
  read.status === 'value' && typeof read.value === 'number' && Number.isFinite(read.value) ? read.value : undefined;
const booleanRead = (read: Readable): boolean | undefined =>
  read.status === 'value' && typeof read.value === 'boolean' ? read.value : undefined;
const textRead = (read: Readable): string | undefined =>
  read.status === 'value' && typeof read.value === 'string' ? read.value : undefined;
const literal = <T extends string | number | boolean | null>(value: T) => ({ type: 'literal' as const, value });

/**
 * The old-app Bed target face projected onto the reusable authored dial. The provider supplies range, value and eligibility;
 * this component only confirms scope and never runs an action.
 */
export function BedTargetDialPreview({ node, sourceId, size, label, a11yLabel, scope, unavailableText, failureText }: BedTargetDialPreviewProps) {
  const target = numberRead(useSourceRead(sourceId, ['target']));
  const minimum = numberRead(useSourceRead(sourceId, ['min'])) ?? -10;
  const maximum = numberRead(useSourceRead(sourceId, ['max'])) ?? 10;
  const step = numberRead(useSourceRead(sourceId, ['step'])) ?? 1;
  const canSet = booleanRead(useSourceRead(sourceId, ['canSetTarget'])) ?? false;
  const on = booleanRead(useSourceRead(sourceId, ['isOn'])) ?? false;
  const available = booleanRead(useSourceRead(sourceId, ['available'])) ?? false;
  const action = textRead(useSourceRead(sourceId, ['action'])) ?? 'off';
  const actionText = textRead(useSourceRead(sourceId, ['actionText'])) ?? unavailableText;
  const currentText = textRead(useSourceRead(sourceId, ['currentText']));
  const phase = textRead(useSourceRead(sourceId, ['schedulePhase']));
  const providerId = textRead(useSourceRead(sourceId, ['providerId']));
  const providerTitle = textRead(useSourceRead(sourceId, ['title'])) ?? label;
  const side = textRead(useSourceRead(sourceId, ['side']));
  const editKey = JSON.stringify([node.id, sourceId, providerId, providerTitle, side, phase, canSet, minimum, maximum, step]);
  const [scopeRequest, setScopeRequest] = useState<{ key: string; bed: string; phase: string; target: string }>();
  useEffect(() => setScopeRequest(undefined), [editKey]);

  let digits = 0;
  for (let value = Math.abs(step); digits < 2 && Math.abs(Math.round(value) - value) > 1e-9; digits += 1, value *= 10) { /* grid precision */ }
  const signed = (value: number, places = digits) => {
    const rounded = Number(value.toFixed(places)) + 0;
    return `${rounded > 0 ? '+' : ''}${rounded.toFixed(places)}`;
  };
  const ink = action === 'heating'
    ? { type: 'solid-rgb' as const, red: 205, green: 84, blue: 1 }
    : action === 'cooling'
      ? { type: 'solid-rgb' as const, red: 44, green: 142, blue: 152 }
      : { type: 'system-ink' as const, role: 'secondary' as const };
  const dial: AuthoredDialNode = {
    id: `${node.id}-dial`, title: node.title, type: 'dial-control', layout: node.layout,
    props: {
      range: { min: minimum, max: maximum, step },
      size,
      stoppers: [{
        id: 'target', value: literal(target ?? null), label: literal(label), ink,
      }],
      center: {
        top: literal(actionText),
        value: { shows: 'target', fractionDigits: digits, unit: '' },
        caption: currentText ? literal(currentText) : undefined,
      },
      unavailableText,
      failureText,
    },
    a11y: { label: literal(a11yLabel) },
  };
  return <div className="sh-bed-target">
    <AuthoredDialControlNode key={editKey} node={dial} presentation={{
      enabled: canSet,
      number: (number, fractionDigits) => signed(number, fractionDigits),
      primaryText: () => available && !on ? 'OFF' : undefined,
      captionIcon: { name: 'thermometer.medium' },
    }} onCommit={({ value: committed }) => {
      if (canSet && phase && phase !== 'outside') setScopeRequest({
        key: editKey, bed: providerTitle,
        phase: phase.slice(0, 1).toUpperCase() + phase.slice(1), target: signed(committed),
      });
    }}/>
    {scopeRequest?.key === editKey && <section className="sh-device sh-bed-scope" role="dialog" aria-label={scope.title}>
      <h2 className="sh-row-primary">{scope.title}</h2>
      {scope.message && <p>{scope.messageFormat === 'bed-scope'
        ? scope.message.replace(/\{(bed|phase|target)\}/g, (_, key: 'bed' | 'phase' | 'target') => scopeRequest[key])
        : scope.message}</p>}
      <div role="group" aria-label="Bed temperature scope">
        <button type="button" onClick={() => setScopeRequest(undefined)}>{scope.tonightLabel}</button>
        <button type="button" onClick={() => setScopeRequest(undefined)}>{scope.allNightsLabel}</button>
        <button type="button" onClick={() => setScopeRequest(undefined)}>{scope.cancelLabel}</button>
      </div>
    </section>}
  </div>;
}

const humidifierInk = { type: 'solid-rgb' as const, red: 48, green: 180, blue: 220 };
const comfortInk = { type: 'rgba' as const, red: 67, green: 160, blue: 71, alpha: 0.92 };
const highInk = { type: 'rgba' as const, red: 251, green: 140, blue: 0, alpha: 0.9 };
type HumidifierDialPreviewProps = {
  node: Pick<DialNode, 'id' | 'title' | 'layout'>;
  sourceId: string;
  command: HumidifierNumberDialNode['binding']['command'];
  labels: HumidifierNumberDialNode['props']['labels'];
  faultFeedback?: 'shared';
  presentation?: HumidifierNumberDialNode['props']['presentation'];
};

/**
 * The legacy Humidifier dial adapter and its projection mount point share one numeric face and one source policy.
 * The adapter creates no action: Preview edits stay local in both Edit and Use.
 */
export function HumidifierDialPreview({ node, sourceId, command, labels, faultFeedback, presentation }: HumidifierDialPreviewProps) {
  const { largeText } = useRender();
  const device = useDevice(sourceId);
  const mist = command === 'mist';
  const mode = device.text('mode');
  if (!mist && mode !== 'Target Humidity') return null;
  const powerOn = device.flag('powerOn');
  const value = mist ? device.number('mistLevel') : device.number('targetHumidity');
  const current = mist ? device.number('currentMistLevel') : device.number('currentHumidity');
  const canSet = mist ? device.flag('canSetMist') : device.flag('canSetTarget');
  const sleep = mode === 'Sleep';
  const primaryText = mist && sleep ? labels.sleep : mist && !powerOn ? labels.off : undefined;
  const humidity = device.text('humidityText') ?? labels.unavailable;
  const caption = mist
    ? powerOn ? `${current === undefined ? '' : `Level ${current} • `}${humidity} current` : undefined
    : `${humidity} current`;
  const dimmed = mist && (!powerOn || sleep);
  const unavailable = device.phase === 'loading' ? labels.loading : labels.unavailable;
  const readout = mist
    ? primaryText ?? (value === undefined ? undefined : String(value))
    : value === undefined ? undefined : `${value}%`;
  const dial: AuthoredDialNode = {
    id: `${node.id}-dial`,
    title: node.title,
    type: 'dial-control',
    layout: node.layout,
    props: {
      range: mist ? { min: 0, max: 9, step: 1 } : { min: 40, max: 80, step: 5 },
      size: mist ? 'modal' : 'compact',
      stoppers: [{
        id: 'value',
        value: literal(value ?? null),
        label: literal(node.title),
        spokenValue: mist ? '{value}' : '{value} percent',
        ink: humidifierInk,
      }],
      reading: current === undefined ? undefined : { value: literal(current), ink: humidifierInk },
      ...(mist ? {} : { bands: [
        { from: 40, to: 50, ink: comfortInk },
        { from: 60, to: 80, ink: highInk },
      ] }),
      center: {
        ...(largeText ? {} : { top: literal(labels.action) }),
        value: { shows: 'value', fractionDigits: 0, unit: mist ? '' : '%' },
        caption: largeText || caption === undefined ? undefined : literal(caption),
      },
      ...(dimmed ? { dimmedWhen: {
        type: 'compare' as const, op: 'eq' as const,
        left: literal(true), right: literal(true),
      } } : {}),
      unavailableText: unavailable,
      failureText: labels.failed,
    },
    a11y: {
      label: literal(`${node.title}${readout === undefined ? '' : `, ${readout}`}${caption ? `, ${caption}` : ''}`),
    },
  };
  const fault = device.text('fault') === 'tank' ? labels.tankFault
    : device.text('fault') === 'water' ? labels.waterFault : undefined;
  const sharedFault = faultFeedback === 'shared';
  const targetWarning = !mist && device.phase !== 'loading' && (sharedFault
    ? !device.flag('targetHumidityValid') ? labels.invalidTarget
      : value !== undefined && value > 60 ? labels.highTarget : undefined
    : value !== undefined && (!device.flag('targetHumidityValid')
      ? labels.invalidTarget : value > 60 ? labels.highTarget : undefined));
  const warning = sharedFault ? targetWarning : fault ?? targetWarning;
  const editKey = JSON.stringify([node.id, sourceId, command, value, mode, powerOn, canSet]);
  return <div className="sh-device">
    {presentation?.type === 'section-heading' && !largeText
      ? <h2 className="sh-section-header sh-device-section-heading" aria-hidden="true">{labels.action}</h2> : null}
    <DialControlNode key={editKey} node={dial} presentation={{
      enabled: canSet && device.phase !== 'loading',
      primaryText: () => primaryText,
      numeralEmphasis: mist ? undefined : 'prominent',
    }}/>
    {largeText && <div className="sh-device-dial-support" aria-hidden="true">
      <strong>{labels.action}</strong>
      {caption && <span>{caption}</span>}
    </div>}
    {warning && <p className="sh-device-footnote" role="note">{warning}</p>}
    {labels.footnote && <p className="sh-device-footnote">{labels.footnote}</p>}
  </div>;
}

/**
 * `dial-control`: one or two stoppers on the thermostat's ring (270 degrees from 135 degrees), a reading marker, bands, tick dots and the readout in the
 * middle, as the app draws it. In Use a stopper drags and an arrow key on a focused stopper moves it one step; a tap on the ring moves the nearest one. The
 * arithmetic is `dial-control-math.ts` (the shared corpus pins it); this draws and sends. A stopper stays where it was put until its own read reports a
 * value that differs from the one it was read at, as the shipped dial keeps an edit until Home Assistant answers. In Edit the dial is drawn and inert.
 */
export function DialControlNode({ node, presentation, onCommit }: {
  node: DialNode;
  presentation?: DialControlPresentation;
  onCommit?: (commit: DialControlCommit) => void;
}) {
  if ('binding' in node) {
    if (isBedSideDialControlNode(node)) {
      const stopper = node.props.stoppers[0];
      return <BedTargetDialPreview node={node} sourceId={node.binding.sourceId} size={node.props.size}
        label={stopper.label.value} a11yLabel={node.a11y.label.value} scope={node.props.scope}
        unavailableText={node.props.unavailableText} failureText={node.props.failureText}/>;
    }
    if (isHumidifierDialControlNode(node)) {
      return <HumidifierDialPreview node={node} sourceId={node.binding.sourceId} command={node.binding.command}
        labels={node.props.labels} faultFeedback={node.props.faultFeedback} presentation={node.props.presentation}/>;
    }
  }
  return <AuthoredDialControlNode node={node} presentation={presentation} onCommit={onCommit}/>;
}

function AuthoredDialControlNode({ node, presentation, onCommit }: {
  node: AuthoredDialNode;
  presentation?: DialControlPresentation;
  onCommit?: (commit: DialControlCommit) => void;
}) {
  const { props } = node;
  const { env, mode, run, dispatch, store } = useRender();
  const authoredEnabled = useEnabled(node.enabledWhen, `${node.id}/enabled`);
  const enabled = presentation?.enabled ?? authoredEnabled;
  const selected = useIsSelected(store, `node:${node.id}`);
  const top = useOperand(props.center.top, '', `${node.id}/top`).text;
  const captionSpec = props.center.caption;
  const formattedCaption = captionSpec !== 'stoppers' && captionSpec?.type === 'stopper-values' ? captionSpec : undefined;
  const captionIcon = formattedCaption?.icon ?? presentation?.captionIcon;
  const caption = useOperand(captionSpec === 'stoppers' || captionSpec?.type === 'stopper-values' ? undefined : captionSpec, '', `${node.id}/caption`).text;
  const name = useOperand(node.a11y.label, '', `${node.id}/a11y-label`).text;
  const spoken = useOperand(node.a11y.value, '', `${node.id}/a11y-value`).text;
  const wrapper = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  /** The stopper being dragged and where its stop mark stands. */
  const [drag, setDrag] = useState<{ id: string; value: number } | undefined>();
  const [placed, setPlaced] = useState<Record<string, { value: number; at: number | null; until: number; hasAction: boolean }>>({});
  const placedRef = useRef(placed);
  const dragRef = useRef<{ id: string; value: number } | undefined>(undefined);
  const activeStopper = useRef<string | undefined>(undefined);

  const { range } = props;
  const read = props.stoppers.map(stopper => numberOf(stopper.value, env));
  const readKey = read.join(',');
  const updatePlaced = (next: typeof placed) => { if (next !== placedRef.current) { placedRef.current = next; setPlaced(next); } };
  const hasAction = (index: number) => Boolean(node.action || props.stoppers[index]?.action);
  const isEngineOwned = (id: string, index: number) => hasAction(index) && (!node.action || (activeStopper.current ?? props.stoppers[0]?.id) === id);
  const placedValue = (stopper: Stopper, at: number): number | null => {
    const kept = placedRef.current[stopper.id];
    if (!kept || Date.now() >= kept.until) return read[at];
    if (hasAction(at)) {
      if (read[at] !== null && Math.abs(read[at] - kept.value) <= range.step / 2) return read[at];
      return kept.value;
    }
    return kept.at === read[at] ? kept.value : read[at];
  };
  useEffect(() => {
    const prev = placedRef.current, next: typeof prev = {};
    let changed = false;
    const now = Date.now();
    for (const [id, item] of Object.entries(prev)) {
      const at = props.stoppers.findIndex(stopper => stopper.id === id);
      const live = at >= 0 ? read[at] : null;
      const matched = item.hasAction ? (live !== null && Math.abs(live - item.value) <= range.step / 2) : live !== item.at;
      if (now < item.until && !matched) next[id] = item;
      else changed = true;
    }
    if (changed) updatePlaced(next);
  }, [readKey, range.step, props.stoppers]);
  useEffect(() => {
    const expiries = Object.values(placed).map(item => item.until).filter(Number.isFinite);
    if (expiries.length === 0) return;
    const soonest = Math.min(...expiries);
    const timer = setTimeout(() => {
      const now = Date.now();
      const prev = placedRef.current, next: typeof prev = {};
      let changed = false;
      for (const [key, item] of Object.entries(prev)) {
        if (now < item.until) next[key] = item;
        else changed = true;
      }
      if (changed) updatePlaced(next);
    }, Math.max(0, soonest - Date.now()));
    return () => clearTimeout(timer);
  }, [placed]);
  const values = (id: string, value: number): Record<string, number> => Object.fromEntries(props.stoppers.map((stopper, index) => [stopper.id, stopper.id === id ? value : (dragRef.current?.id === stopper.id ? dragRef.current.value : displayed(stopper, index))]).filter(([, v]) => v !== null) as [string, number][]);
  const send = (index: number, value: number, _use: 'action' | 'zero', _values: Record<string, import('../../shared/types').Json> | undefined, done?: (ok: boolean) => void, tag?: string) => {
    if (props.temperatureCommand) { done?.(true); return; }
    const id = node.action ? (tag ?? activeStopper.current ?? props.stoppers[index].id) : props.stoppers[index].id;
    const own = props.stoppers[index]?.action;
    const call = node.action ?? own;
    const complete = (ok: boolean) => done?.(ok);
    const payload = values(id, value);
    if (call && dispatch) dispatch(call, node.action ? undefined : value, undefined, payload, complete);
    else { if (call) run(call, node.action ? undefined : value, undefined, payload); complete(true); }
    onCommit?.({ id, value, values: payload });
  };
  const engine = (index: number) => useContinuousCommit({ site: node.action ? node.id : `${node.id}#${props.stoppers[index]?.id ?? index}`, live: node.action ? read[props.stoppers.findIndex(stopper => stopper.id === activeStopper.current)] ?? read[index] ?? undefined : read[index] ?? undefined,
    config: { policy: props.commit ?? 'release', ...range, holdMs: holdMsFor(node.action ?? props.stoppers[index]?.action), hasAction: Boolean(node.action || props.stoppers[index]?.action || onCommit), hasDragCall: hasContinuousCall(node.onDragChange), hasZeroAction: false }, slots: node,
    values: (tag, value) => {
      const target = node.action ? (tag ?? activeStopper.current ?? props.stoppers[index].id) : props.stoppers[index].id;
      const targetIndex = props.stoppers.findIndex(stopper => stopper.id === target);
      return values(target, value ?? (dragRef.current?.id === target ? dragRef.current.value : read[targetIndex >= 0 ? targetIndex : index] ?? range.min));
    },
    execute: (value, use, payload, done, tag) => send(index, value, use, payload, done, tag) });
  const first = engine(0), second = engine(1);
  const lane = (id: string) => node.action ? first : props.stoppers.findIndex(stopper => stopper.id === id) === 1 ? second : first;
  const displayed = (stopper: Stopper, at: number): number | null => {
    if (isEngineOwned(stopper.id, at)) return lane(stopper.id).displayedNow() ?? read[at];
    return placedValue(stopper, at);
  };
  const valueOf = (stopper: Stopper, at: number): number | null => {
    if (dragRef.current?.id === stopper.id) return dragRef.current.value;
    if (drag?.id === stopper.id) return drag.value;
    return displayed(stopper, at);
  };
  const place = (id: string, value: number) => {
    const at = props.stoppers.findIndex(stopper => stopper.id === id);
    if (at < 0 || hasAction(at)) return;
    updatePlaced({ ...placedRef.current, [id]: { value, at: read[at], until: Number.POSITIVE_INFINITY, hasAction: false } });
  };
  const select = (id: string) => {
    const previous = activeStopper.current;
    if (node.action && previous && previous !== id && (first.isHoldingNow() || first.isDraggingNow())) {
      const at = props.stoppers.findIndex(stopper => stopper.id === previous);
      const value = first.displayedNow();
      if (at >= 0 && value !== undefined) {
        const next = { ...placedRef.current, [previous]: { value, at: read[at], until: Date.now() + holdMsFor(node.action), hasAction: true } };
        delete next[id]; updatePlaced(next);
      }
    }
    if (node.action && previous !== id && placedRef.current[id]) { const next = { ...placedRef.current }; delete next[id]; updatePlaced(next); }
    activeStopper.current = id;
  };
  const side = (operand: Operand | undefined) => (operand === undefined ? undefined : numberOf(operand, env));
  const input: DialControlInput = {
    range,
    stoppers: props.stoppers.map((stopper, at): DialControlStopper => ({
      id: stopper.id, value: valueOf(stopper, at),
      ...(stopper.limit ? { limit: { min: side(stopper.limit.min), max: side(stopper.limit.max) } } : {}),
    })),
    ...(props.between ? { between: { rule: props.between.rule, ...(props.between.gap === undefined ? {} : { gap: numberOf(props.between.gap, env) }) } } : {}),
  };
  const state = dialControlState(input);
  const dimmed = props.dimmedWhen ? evaluatePredicate(props.dimmedWhen, env) === 'yes' : false;
  const usable = mode === 'use' && !props.temperatureCommand && enabled && state === 'editable';

  // The ring, in the app's 320 point square scaled to the dial's size.
  const px = SIZES[props.size], scale = px / 320, c = px / 2, r = UNIT.radius * scale, ringWidth = UNIT.ring * scale;
  const sign = props.mirrors ? -1 : 1;
  const point = (share: number, radius = r) => {
    const angle = (DIAL_CONTROL_SWEEP.start + DIAL_CONTROL_SWEEP.length * share) * Math.PI / 180;
    return [c + sign * radius * Math.cos(angle), c + radius * Math.sin(angle)] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = point(from), [x2, y2] = point(to);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${(to - from) * DIAL_CONTROL_SWEEP.length > 180 ? 1 : 0} ${sign === 1 ? 1 : 0} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  const share = (value: number) => ringShare(range, value);
  const ink = (slot: Parameters<typeof resolveLook>[0]) => dialInkColor(resolveLook(slot as { type: string }, env));

  const drawn = props.stoppers.map((stopper, at) => ({ stopper, at, value: valueOf(stopper, at) })).filter((entry): entry is { stopper: Stopper; at: number; value: number } => entry.value !== null);
  const reading = props.reading ? numberOf(props.reading.value, env) : null;
  const shows = props.center.value.shows;
  const centre = shows === 'reading' ? reading : drawn.find(entry => entry.stopper.id === shows)?.value ?? null;
  const { fractionDigits: digits, unit } = props.center.value;
  const factor = 10 ** digits;
  const localizedNumber = (value: number, minimumFractionDigits: number) =>
    new Intl.NumberFormat(undefined, { useGrouping: false, minimumFractionDigits, maximumFractionDigits: digits })
      .format(roundHalfAwayFromZero(value * factor) / factor + 0);
  const formatNumber = (value: number) => presentation?.number?.(value, digits) ?? shownNumber(value, digits);
  const stopperText = drawn.map(entry => formattedCaption ? localizedNumber(entry.value, digits) : formatNumber(entry.value)).join(' · ');
  const captionText = formattedCaption ? stopperText + (drawn.length === 1 ? unit : '') : captionSpec === 'stoppers' ? stopperText : caption;
  const unavailable = state === 'unavailable' && (!props.temperatureCommand || reading === null);
  const context = formattedCaption?.context;
  const numeral = presentation?.primaryText?.(centre) ?? (centre === null ? '–' : context ? localizedNumber(centre, 0) : formatNumber(centre));
  const readoutName = name || node.title;
  const readoutSpeech = context
    ? [readoutName, top,
      !unavailable && centre !== null ? context.current.replace('{value}', numeral + unit) : context.unknownCurrent,
      !unavailable && captionText ? context.setpoints.replace('{value}', captionText) : undefined].filter(Boolean).join(', ')
    : `${readoutName}${spoken ? `, ${spoken}` : centre !== null ? `, ${numeral} ${unit}`.trimEnd() : ''}`;
  // Read-only and not enabled are the readout only: no stoppers, no trails, no slider elements (proposal, sections 1 and 3).
  const showStoppers = state === 'editable' && enabled;

  // MARK: Sending

  /** The value under a pointer, on the grid, for a stopper (or the nearest one when `id` is absent). */
  const rawAt = (event: { clientX: number; clientY: number }): number | undefined => {
    const box = (svg.current ?? wrapper.current)?.getBoundingClientRect();
    if (!box || box.width === 0) return undefined;
    const x = event.clientX - (box.left + box.width / 2), y = event.clientY - (box.top + box.height / 2);
    // Degrees clockwise from 3 o'clock; a mirrored dial reads the angle about the vertical axis.
    const degrees = (Math.atan2(y, sign * x) * 180 / Math.PI + 360) % 360;
    const along = (degrees - DIAL_CONTROL_SWEEP.start + 360) % 360;
    const held = along > DIAL_CONTROL_SWEEP.length ? (along - DIAL_CONTROL_SWEEP.length < (360 - DIAL_CONTROL_SWEEP.length) / 2 ? DIAL_CONTROL_SWEEP.length : 0) : along;
    return range.min + (held / DIAL_CONTROL_SWEEP.length) * (range.max - range.min);
  };
  const start = (id: string) => (event: PointerEvent<HTMLElement>) => {
    if (!usable) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const found = input.stoppers.find(item => item.id === id);
    if (found?.value != null) { select(id); dragRef.current = { id, value: found.value }; setDrag(dragRef.current); lane(id).begin(found.value, id); }
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const dragging = dragRef.current ?? drag;
    if (!dragging) return;
    const raw = rawAt(event);
    if (raw === undefined) return;
    const moved = moveStopper({ ...input, stoppers: input.stoppers.map(item => (item.id === dragging.id ? { ...item, value: read[props.stoppers.findIndex(s => s.id === item.id)] } : item)) }, dragging.id, raw);
    if (moved && moved.value !== dragging.value) { dragRef.current = { id: dragging.id, value: moved.value }; setDrag(dragRef.current); lane(dragging.id).move(moved.value); }
  };
  const finish = () => {
    const dragging = dragRef.current ?? drag;
    if (!dragging) return;
    const { id, value } = dragging;
    setDrag(undefined); dragRef.current = undefined;
    place(id, value);
    const at = props.stoppers.findIndex(stopper => stopper.id === id);
    lane(id).release(value, read[at] ?? undefined);
  };
  const tap = (event: { clientX: number; clientY: number }) => {
    if (!usable || dragRef.current || drag) return;
    const raw = rawAt(event);
    if (raw === undefined) return;
    const id = nearestStopper(input, raw);
    const moved = id ? moveStopper(input, id, raw) : null;
    if (id && moved) { const found = input.stoppers.find(item => item.id === id); if (found?.value != null) { select(id); place(id, moved.value); lane(id).begin(found.value, id); const at = props.stoppers.findIndex(stopper => stopper.id === id); lane(id).release(moved.value, read[at] ?? undefined); } }
  };
  const key = (id: string) => (event: KeyboardEvent<HTMLElement>) => {
    if (!usable) return;
    const bounds = stopBounds(input, id);
    const found = input.stoppers.find(item => item.id === id);
    if (!bounds || found?.value == null) return;
    let next: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = adjustStopper(input, id, 1);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = adjustStopper(input, id, -1);
    else if (event.key === 'PageUp') next = moveStopper(input, id, found.value + 10 * range.step)?.value ?? null;
    else if (event.key === 'PageDown') next = moveStopper(input, id, found.value - 10 * range.step)?.value ?? null;
    else if (event.key === 'Home') next = moveStopper(input, id, range.min)?.value ?? null;
    else if (event.key === 'End') next = moveStopper(input, id, range.max)?.value ?? null;
    else return;
    event.preventDefault();
    if (next !== null && next !== found.value) {
      const snapped = snapToStep(range, next);
      select(id);
      place(id, snapped);
      const projectedOnly = !node.action && !props.stoppers.some(s => s.action) && Boolean(onCommit);
      if (projectedOnly) { lane(id).begin(found.value, id); lane(id).release(snapped); }
      else lane(id).step(snapped, id, found.value);
    }
  };

  // MARK: Drawing

  const bounds = drag ? stopBounds({ ...input, stoppers: input.stoppers.map(item => (item.id === drag.id ? { ...item, value: drag.value } : item)) }, drag.id) : null;
  const marks = [bounds?.lowerMark, bounds?.upperMark].filter((mark): mark is number => typeof mark === 'number');
  const failure = selected && mode === 'edit' && props.failureText ? props.failureText.replace('{value}', formatNumber(drawn[0]?.value ?? range.min)) : '';
  return <div ref={wrapper} className={`sh-dc sh-dc-${props.size}`} role="group" aria-label={context ? undefined : readoutName} data-testid="dial-control" data-state={unavailable ? 'unavailable' : state === 'read-only' || !enabled ? 'read-only' : undefined}
    data-dimmed={dimmed || undefined} data-use={usable || undefined} style={{ '--dc-px': `${px}px` } as CSSProperties}
    onPointerMove={move} onPointerUp={finish} onPointerCancel={() => { const dragging = dragRef.current ?? drag; if (dragging) { const at = props.stoppers.findIndex(stopper => stopper.id === dragging.id); lane(dragging.id).cancel(read[at] ?? undefined); } dragRef.current = undefined; setDrag(undefined); }}>
    <svg ref={svg} viewBox={`0 0 ${px} ${px}`} width={px} height={px} aria-hidden="true" focusable="false" onClick={tap}>
      <path className="sh-dc-track" d={arc(0, 1)} strokeWidth={ringWidth} strokeLinecap="round" fill="none"/>
      {props.bands?.map((band, index) => <path key={index} className="sh-dc-band" d={arc(share(band.from), share(band.to))} strokeWidth={ringWidth} fill="none" style={{ stroke: ink(band.ink) }}/>)}
      {showStoppers && drawn.map(({ stopper, value }) => stopper.trail && stopper.trail !== 'none'
        ? <path key={stopper.id} className="sh-dc-trail" data-trail={stopper.trail} d={stopper.trail === 'from-start' ? arc(0, share(value)) : arc(share(value), 1)} strokeWidth={ringWidth} strokeLinecap="round" fill="none"
          style={{ stroke: ink(stopper.trailInk ?? stopper.ink) }}/> : null)}
      {props.ticks && tickValues(range, props.ticks.every).map(tick => {
        const [x, y] = point(share(tick));
        // White on a trail or a band, the label colour on bare track.
        const onInk = props.bands?.some(band => tick >= band.from && tick <= band.to) || (showStoppers && drawn.some(({ stopper, value }) => (stopper.trail === 'from-start' && tick <= value) || (stopper.trail === 'to-end' && tick >= value)));
        return <circle key={tick} className="sh-dc-tick" data-on-ink={onInk || undefined} cx={x} cy={y} r={UNIT.tick * scale}/>;
      })}
      {marks.map(mark => { const [x1, y1] = point(share(mark), r - ringWidth / 2 - UNIT.stopPast * scale), [x2, y2] = point(share(mark), r + ringWidth / 2 + UNIT.stopPast * scale);
        return <line key={mark} className="sh-dc-stop" data-testid="stop-mark" x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={UNIT.stopLine * scale}/>; })}
      {props.reading && reading !== null && !unavailable && (() => { const [x, y] = point(share(reading)); return <circle className="sh-dc-reading" cx={x} cy={y} r={UNIT.marker * scale} strokeWidth={UNIT.markerRim * scale} style={{ fill: ink(props.reading.ink) }}/>; })()}
      {showStoppers && drawn.map(({ stopper, value }) => { const [x, y] = point(share(value));
        return <circle key={stopper.id} className="sh-dc-knob" data-stopper={stopper.id} data-held={drag?.id === stopper.id || undefined} cx={x} cy={y} r={UNIT.knob * scale} strokeWidth={UNIT.rim * scale} style={{ stroke: ink(stopper.ink) }}/>; })}
    </svg>
    <div className="sh-dc-readout" role="img" aria-label={readoutSpeech} data-numeral-emphasis={presentation?.numeralEmphasis}>
      {unavailable ? <span className="sh-dc-note">{props.unavailableText}</span> : <>
        {top && <small>{top}</small>}
        <strong>{numeral}{unit && <sup>{unit}</sup>}</strong>
        {captionText && <span className={captionIcon ? 'sh-dc-caption' : undefined}><Glyph symbol={captionIcon} size={13}/>{captionText}</span>}
      </>}
    </div>
    {showStoppers && drawn.map(({ stopper, value }) => {
      const [x, y] = point(share(value));
      const unit = props.center.value.unit;
      const text = stopper.spokenValue ? stopper.spokenValue.replace('{value}', formatNumber(value)) : `${formatNumber(value)}${unit ? ` ${unit}` : ''}`;
      const stopperLabel = stopperName(stopper, env);
      return <div key={stopper.id} className="sh-dc-handle" role="slider" tabIndex={usable ? 0 : -1} aria-label={stopperLabel} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={value} aria-valuetext={text}
        aria-disabled={!usable || undefined} aria-orientation="horizontal" data-stopper={stopper.id} data-testid={`stopper-${stopper.id}`}
        style={{ left: `${(x / px) * 100}%`, top: `${(y / px) * 100}%` }} onPointerDown={start(stopper.id)} onKeyDown={key(stopper.id)} onClick={event => event.stopPropagation()}/>;
    })}
    {failure && <p className="sh-dc-failure" role="status" data-testid="failure-caption">{failure}</p>}
  </div>;
}

/** A stopper's VoiceOver name: its text slot, read now. */
function stopperName(stopper: Stopper, env: Environment): string {
  const { label } = stopper;
  const result = resolveTextResult(label, evaluateOperand(label.type === 'expr' ? label.value : label, env));
  return result.status === 'value' ? scalarText(result.value) ?? stopper.id : stopper.id;
}
