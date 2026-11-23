import { useEffect, useState } from 'react';
import { DialControlNode } from '../dial-control';
import { Glyph, useSourceRead, type NodeOf } from '../shared';

type Props = NodeOf<'bedroom-control'>['props'];
const hasOptions = (props: Props): props is Extract<Props, { options: readonly { label: string }[] }> => 'options' in props;

/** A labelled row with a value on the right, the bedroom's resting look until the provider reports. */
function ValueRow({ label, children }: { label: string; children?: React.ReactNode }) {
  return <div className="sh-control sh-control-row"><span className="sh-row-primary">{label}</span>{children ?? <span className="sh-row-value">--</span>}</div>;
}
const Switch = ({ label }: { label: string }) => <span className="sh-switch" role="switch" aria-checked={false} aria-label={label}><span/></span>;

type BedTargetProps = Extract<Props, { control: 'bed-target' }>;
type Readable = ReturnType<typeof useSourceRead>;
const numberRead = (read: Readable): number | undefined =>
  read.status === 'value' && typeof read.value === 'number' && Number.isFinite(read.value) ? read.value : undefined;
const booleanRead = (read: Readable): boolean | undefined =>
  read.status === 'value' && typeof read.value === 'boolean' ? read.value : undefined;
const textRead = (read: Readable): string | undefined =>
  read.status === 'value' && typeof read.value === 'string' ? read.value : undefined;
const literal = (value: string) => ({ type: 'literal' as const, value });

function BedTargetDial({ node, props }: { node: NodeOf<'bedroom-control'>; props: BedTargetProps }) {
  const target = numberRead(useSourceRead(props.sourceId, ['target']));
  const minimum = numberRead(useSourceRead(props.sourceId, ['min'])) ?? -10;
  const maximum = numberRead(useSourceRead(props.sourceId, ['max'])) ?? 10;
  const step = numberRead(useSourceRead(props.sourceId, ['step'])) ?? 1;
  const canSet = booleanRead(useSourceRead(props.sourceId, ['canSetTarget'])) ?? false;
  const on = booleanRead(useSourceRead(props.sourceId, ['isOn'])) ?? false;
  const available = booleanRead(useSourceRead(props.sourceId, ['available'])) ?? false;
  const action = textRead(useSourceRead(props.sourceId, ['action'])) ?? 'off';
  const actionText = textRead(useSourceRead(props.sourceId, ['actionText'])) ?? props.unavailableText;
  const currentText = textRead(useSourceRead(props.sourceId, ['currentText']));
  const phase = textRead(useSourceRead(props.sourceId, ['schedulePhase']));
  const providerId = textRead(useSourceRead(props.sourceId, ['providerId']));
  const providerTitle = textRead(useSourceRead(props.sourceId, ['title'])) ?? props.label;
  const side = textRead(useSourceRead(props.sourceId, ['side']));
  const editKey = JSON.stringify([node.id, props.sourceId, providerId, providerTitle, side, phase, canSet, minimum, maximum, step]);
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
  const value = {
    type: 'literal' as const,
    value: target ?? null,
  };
  const dial: NodeOf<'dial-control'> = {
    id: `${node.id}-dial`, title: node.title, type: 'dial-control' as const, layout: node.layout,
    props: {
      range: { min: minimum, max: maximum, step },
      size: 'modal' as const,
      stoppers: [{
        id: 'target', value, label: literal(`${props.label} target level`), ink,
      }],
      center: {
        top: literal(actionText),
        value: { shows: 'target', fractionDigits: digits, unit: '' },
        caption: currentText ? literal(currentText) : undefined,
      },
      unavailableText: props.unavailableText,
      failureText: `Couldn't change ${props.label}. It shows its current value.`,
    },
    a11y: { label: literal(`${props.label}, ${actionText}${target === undefined ? '' : `, target ${signed(target)}`}${currentText ? `, ${currentText}` : ''}`) },
  };

  return <div className="sh-bed-target">
    <DialControlNode key={editKey} node={dial} presentation={{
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
    {scopeRequest?.key === editKey && <section className="sh-device sh-bed-scope" role="dialog" aria-label={props.scope.title}>
      <h2 className="sh-row-primary">{props.scope.title}</h2>
      {props.scope.message && <p>{props.scope.messageFormat === 'bed-scope'
        ? props.scope.message.replace(/\{(bed|phase|target)\}/g, (_, key: 'bed' | 'phase' | 'target') => scopeRequest[key])
        : props.scope.message}</p>}
      <div role="group" aria-label="Bed temperature scope">
        <button type="button" onClick={() => setScopeRequest(undefined)}>{props.scope.tonightLabel}</button>
        <button type="button" onClick={() => setScopeRequest(undefined)}>{props.scope.allNightsLabel}</button>
        <button type="button" onClick={() => setScopeRequest(undefined)}>{props.scope.cancelLabel}</button>
      </div>
    </section>}
  </div>;
}

/**
 * `bedroom-control`: one control of the bedroom screens (`UKServerUIBedroomControl`). The kinds draw by shape: tiles for
 * the bed, wake light and add-alarm entries, the shared dial for the bed target, a segmented choice for ramps, holds,
 * weekdays and kinds, a switch for power and enabled, a field for the name, and a button for actions. Other bedroom
 * controls still render the provider's resting presentation.
 */
export function BedroomControlNode({ node }: { node: NodeOf<'bedroom-control'> }) {
  const { props } = node;
  const label = props.label;
  if (props.control === 'bed-target') return <BedTargetDial node={node} props={props}/>;
  if (props.control === 'bed-tile' || props.control === 'wake-tile' || props.control === 'alarm-add') {
    return <div className="sh-tile" role="group" aria-label={label}><span className="sh-tile-title">{label}</span><span className="sh-tile-line">{props.unavailableText}</span></div>;
  }
  if (props.control === 'bed-mode') {
    return <div className="sh-tile" role="group" aria-label={label}><span className="sh-tile-glyph"><Glyph symbol={props.icon} size={24}/></span>
      <span className="sh-tile-title">{label}</span><span className="sh-tile-line">{props.inactiveLabel}</span></div>;
  }
  if (hasOptions(props)) {
    const heading = 'showsHeading' in props && props.showsHeading === false ? null : <span className="sh-row-primary">{label}</span>;
    return <div className="sh-device">{heading}<span className={`sh-segments ${props.control === 'alarm-weekdays' ? 'sh-weekdays' : ''}`} role="radiogroup" aria-label={label}>
      {props.options.map(option => <span key={option.value} role="radio" aria-checked={false}>{option.label}</span>)}</span></div>;
  }
  switch (props.control) {
    case 'bed-power': case 'alarm-enabled': case 'alarm-wake-link': return <ValueRow label={label}><Switch label={label}/></ValueRow>;
    case 'alarm-save': return <span className="sh-primary-button" role="group" aria-label={label}>{label}</span>;
    case 'alarm-delete': return <span className="sh-primary-button sh-destructive" role="group" aria-label={label}>{label}</span>;
    case 'alarm-reload': case 'bed-snooze': case 'bed-stop': case 'wake-stop': return <span className="sh-secondary-button" role="group" aria-label={label}>{label}</span>;
    case 'alarm-name': return <div className="sh-device">{props.showsHeading === false ? null : <span className="sh-row-primary">{label}</span>}<span className="sh-field-box" aria-label={label}/></div>;
    case 'alarm-feedback': return <p className="sh-device-footnote" role="note">{label}</p>;
    case 'wake-summary': return <div className="sh-info" role="note">{label}</div>;
    default: return <ValueRow label={label}/>;
  }
}
