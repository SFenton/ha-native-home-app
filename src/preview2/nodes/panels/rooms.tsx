import type { CSSProperties } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { HumidifierInfoReadings } from '../../device-state';
import { useRender } from '../../render-context';
import { DialControlNode } from '../dial-control';
import { useDevice, UseButton } from '../device-shared';
import { Glyph, useSourceRead, type NodeOf } from '../shared';

interface RoomItem { id: string; title: string; icon: string; fill: string | null; bodyHint: string; visibilitySourceId: string | null; visibleStates: string[] | null }
const isItem = (value: unknown): value is RoomItem => Boolean(value) && typeof value === 'object' && typeof (value as RoomItem).title === 'string';

/**
 * `room-navigation-grid`: the Rooms page's tiles (`UKServerUIRoomNavigationGrid`): a grid of 150 pt tiles, at most 4 across,
 * equal heights, each tile's glyph on top and its title anchored to the bottom in the room's colour. A room whose visibility
 * source reports another state is left out, as the app does. The order is the configured one; the app's visit ranking is
 * not simulated.
 */
export function RoomNavigationGridNode({ node }: { node: NodeOf<'room-navigation-grid'> }) {
  const { env } = useRender();
  const read = useSourceRead(node.binding.sourceId, ['items']);
  const items = read.status === 'value' && Array.isArray(read.value) ? (read.value as unknown[]).filter(isItem) : [];
  const shown = items.filter(item => {
    if (!item.visibilitySourceId || !item.visibleStates) return true;
    const state = env.read(item.visibilitySourceId, ['state']);
    return state.status === 'value' && item.visibleStates.includes(String(state.value));
  });
  return <div className="sh-grid sh-room-grid" role="group" aria-label={node.title} data-equal="" style={{ '--min': '150px', '--max': 4, '--gap': '12px' } as CSSProperties}>
    {shown.map(item => <div key={item.id} className={`sh-tile sh-anchored ${item.fill ? 'sh-lit' : ''}`} role="group" aria-label={item.title}
      style={item.fill ? { '--fill': item.fill, '--glyph': '#fff' } as CSSProperties : undefined}>
      <span className="sh-tile-glyph"><Glyph symbol={{ name: item.icon }} size={24}/></span>
      <span className="sh-tile-title sh-two-lines">{item.title}</span>
    </div>)}
  </div>;
}

/** The options as a segmented choice, none selected: the app waits for the device's state before it selects one. */
function Segments({ node }: { node: NodeOf<'room-device-control'> }) {
  return <span className="sh-segments" role="radiogroup" aria-label={node.title}>
    {node.props.options.map(option => <span key={option.value} role="radio" aria-checked={false}>{option.label}</span>)}
  </span>;
}
const literal = <T extends string | number | boolean | null>(value: T) => ({ type: 'literal' as const, value });
const humidifierInk = { type: 'solid-rgb' as const, red: 48, green: 180, blue: 220 };
const comfortInk = { type: 'rgba' as const, red: 67, green: 160, blue: 71, alpha: 0.92 };
const highInk = { type: 'rgba' as const, red: 251, green: 140, blue: 0, alpha: 0.9 };

/** The legacy humidifier atom's policy, adapted to the same numeric face used by authored dial controls. */
function HumidifierDial({ node }: { node: NodeOf<'room-device-control'> }) {
  const { largeText } = useRender();
  const device = useDevice(node.binding.sourceId);
  const mist = node.props.control === 'humidifier-mist';
  const mode = device.text('mode');
  if (!mist && mode !== 'Target Humidity') return null;
  const powerOn = device.flag('powerOn');
  const value = mist
    ? device.number('mistLevel')
    : device.number('targetHumidity');
  const current = mist
    ? device.number('currentMistLevel')
    : device.number('currentHumidity');
  const canSet = mist ? device.flag('canSetMist') : device.flag('canSetTarget');
  const sleep = mode === 'Sleep';
  const primaryText = mist && sleep ? node.props.labels.sleep : mist && !powerOn ? node.props.labels.off : undefined;
  const humidity = device.text('humidityText') ?? node.props.labels.unavailable;
  const caption = mist
    ? powerOn
      ? `${current === undefined ? '' : `Level ${current} • `}${humidity} current`
      : undefined
    : `${humidity} current`;
  const dimmed = mist && (!powerOn || sleep);
  const unavailable = device.phase === 'loading' ? node.props.labels.loading : node.props.labels.unavailable;
  const readout = mist
    ? primaryText ?? (value === undefined ? undefined : String(value))
    : value === undefined ? undefined : `${value}%`;
  const dial: NodeOf<'dial-control'> = {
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
        ...(largeText ? {} : { top: literal(node.props.labels.action) }),
        value: { shows: 'value', fractionDigits: 0, unit: mist ? '' : '%' },
        caption: largeText || caption === undefined ? undefined : literal(caption),
      },
      ...(dimmed ? { dimmedWhen: {
        type: 'compare' as const, op: 'eq' as const,
        left: literal(true), right: literal(true),
      } } : {}),
      unavailableText: unavailable,
      failureText: node.props.labels.failed,
    },
    a11y: {
      label: literal(`${node.title}${readout === undefined ? '' : `, ${readout}`}${caption ? `, ${caption}` : ''}`),
    },
  };
  const warning = device.text('fault') === 'tank' ? node.props.labels.tankFault
    : device.text('fault') === 'water' ? node.props.labels.waterFault
      : !mist && value !== undefined && (!device.flag('targetHumidityValid')
        ? node.props.labels.invalidTarget : value > 60 ? node.props.labels.highTarget : undefined);
  const editKey = JSON.stringify([node.id, value, mode, powerOn, canSet]);
  return <div className="sh-device">
    {node.props.presentation?.type === 'section-heading' && !largeText
      ? <h2 className="sh-section-header sh-device-section-heading" aria-hidden="true">{node.props.labels.action}</h2> : null}
    <DialControlNode key={editKey} node={dial} presentation={{
      enabled: canSet && device.phase !== 'loading',
      primaryText: () => primaryText,
      numeralEmphasis: mist ? undefined : 'prominent',
    }}/>
    {largeText && <div className="sh-device-dial-support" aria-hidden="true">
      <strong>{node.props.labels.action}</strong>
      {caption && <span>{caption}</span>}
    </div>}
    {warning && <p className="sh-device-footnote" role="note">{warning}</p>}
    {node.props.labels.footnote && <p className="sh-device-footnote">{node.props.labels.footnote}</p>}
  </div>;
}

function HumidifierPower({ node }: { node: NodeOf<'room-device-control'> }) {
  const device = useDevice(node.binding.sourceId);
  const on = device.flag('powerOn');
  const enabled = device.phase === 'ready' && device.flag('canTogglePower');
  const label = device.phase === 'loading' ? node.props.labels.loading
    : device.phase === 'unavailable' ? node.props.labels.unavailable
      : on ? node.props.labels.off : node.props.labels.on;
  const fault = device.text('fault');
  const message = device.phase === 'loading' ? node.props.labels.loading
    : fault === 'tank' ? node.props.labels.tankFault
      : fault === 'water' ? node.props.labels.waterFault
        : device.phase === 'unavailable' ? node.props.labels.unavailable : null;
  return <div className="sh-device sh-device-power">
    <UseButton className="sh-device-power-capsule" label={label} disabled={!enabled} onPress={() => {}}>
      <Glyph symbol={{ name: 'power' }} size={18}/><span>{label}</span>
    </UseButton>
    {message && <p className="sh-device-footnote" role="status">{message}</p>}
  </div>;
}

function HumidifierInfo({ node }: { node: NodeOf<'room-device-control'> }) {
  const { info, labels } = node.props;
  const device = useDevice(node.binding.sourceId);
  const loading = device.phase === 'loading';
  const reading = !loading && info ? device.get<HumidifierInfoReadings>('info')?.[info] : undefined;
  const tone = loading ? 'neutral' : reading?.tone ?? 'unavailable';
  return <div className="sh-pill" role="group" aria-label={node.title}>
    <div className={`sh-tone-${tone}`} aria-hidden="true"><Glyph symbol={node.icon} size={18}/></div>
    <strong>{node.title}</strong>
    <span>{loading ? labels.loading : reading?.text ?? labels.unavailable}</span>
  </div>;
}

/**
 * `room-device-control`: one configured control of a room device (`UKServerUIRoomDeviceAtom`). Options draw as a segmented
 * choice under the title, power and lock controls as a glass tile, switches as a toggle line, the mist and target controls
 * as the canonical numeric dial, the timer as a stepper.
 */
export function RoomDeviceControlNode({ node }: { node: NodeOf<'room-device-control'> }) {
  const { props } = node;
  const footnote = props.labels.footnote ? <p className="sh-device-footnote">{props.labels.footnote}</p> : null;
  switch (props.control) {
    case 'fan-power': case 'fan-lock': case 'fan-room': case 'grill-detail':
      return <div className="sh-tile" role="group" aria-label={node.title}><span className="sh-tile-glyph"><Glyph symbol={node.icon} size={24}/></span>
        <span className="sh-tile-title">{node.title}</span><span className="sh-tile-line">{props.labels.off}</span></div>;
    case 'humidifier-power':
      return props.presentation?.type === 'capsule' ? <HumidifierPower node={node}/> : <div className="sh-control sh-control-row" role="group" aria-label={node.title}><span className="sh-row-glyph"><Glyph symbol={node.icon} size={20}/></span>
        <span className="sh-row-primary">{node.title}</span><span className="sh-switch" role="switch" aria-checked={false}><span/></span></div>;
    case 'humidifier-display': case 'humidifier-scheduling':
      return <div className="sh-control sh-control-row" role="group" aria-label={node.title}><span className="sh-row-glyph"><Glyph symbol={node.icon} size={20}/></span>
        <span className="sh-row-primary">{node.title}</span><span className="sh-switch" role="switch" aria-checked={false}><span/></span></div>;
    case 'humidifier-mist': case 'humidifier-target': return <HumidifierDial node={node}/>;
    case 'humidifier-timer': return <div className="sh-control sh-control-row" role="group" aria-label={node.title}><span className="sh-row-primary">{node.title}</span>
      <span className="sh-stepper"><span aria-hidden="true"><Minus size={16}/></span><output>{props.labels.off}</output><span aria-hidden="true"><Plus size={16}/></span></span></div>;
    case 'humidifier-info': return <HumidifierInfo node={node}/>;
    case 'fan-timer': return <div className="sh-device"><strong className="sh-device-title">{node.title}</strong><Segments node={node}/>
      <span className="sh-primary-button" aria-hidden="true">{props.options.find(option => option.value === String(props.initialMinutes ?? 30))?.actionLabel ?? props.labels.action}</span>{footnote}</div>;
    default: return <div className="sh-device"><strong className="sh-device-title">{node.title}</strong><Segments node={node}/>{footnote}</div>;
  }
}
