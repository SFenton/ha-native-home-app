import type { CSSProperties } from 'react';
import { useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatDuration } from '../../../shared/composition/duration-format';
import type { HumidifierChoiceControlNode, HumidifierInfoStatusPillNode, HumidifierTimerControlNode } from '../../../shared/composition/schema';
import type { HumidifierInfoReadings } from '../../device-state';
import { useRender } from '../../render-context';
import { HumidifierDialPreview } from '../dial-control';
import { useDevice, UseButton } from '../device-shared';
import { Glyph, points, useSourceRead, type NodeOf } from '../shared';
import { lineStyle, useFoldedGrid } from '../useFoldedGrid';
import { navigationGridDefaults } from '../../../shared/composition/navigation-grid';

interface RoomItem { id: string; title: string; icon: string; fill: string | null; bodyHint: string; visibilitySourceId: string | null; visibleStates: string[] | null }
const isItem = (value: unknown): value is RoomItem => Boolean(value) && typeof value === 'object' && typeof (value as RoomItem).title === 'string';

/**
 * `room-navigation-grid`: the Rooms page's tiles (`UKServerUIRoomNavigationGrid`): a grid of 150 pt tiles, at most 4 across,
 * equal heights, each tile's glyph on top and its title anchored to the bottom in the room's colour. A room whose visibility
 * source reports another state is left out, as the app does. The order is the configured one; the app's visit ranking is
 * not simulated.
 */
export function RoomNavigationGridNode({ node }: { node: NodeOf<'room-navigation-grid'> }) {
  return <NavigationItemsGrid title={node.title} sourceId={node.binding.sourceId} props={navigationGridDefaults}/>;
}

export function NavigationItemsGrid({ title, sourceId, props }: { title: string; sourceId: string; props: NodeOf<'tile-grid'>['props'] }) {
  const { env, textScale = 1 } = useRender();
  const ref = useRef<HTMLDivElement>(null);
  const read = useSourceRead(sourceId, ['items']);
  const items = read.status === 'value' && Array.isArray(read.value) ? (read.value as unknown[]).filter(isItem) : [];
  const shown = items.filter(item => {
    if (!item.visibilitySourceId || !item.visibleStates) return true;
    const state = env.read(item.visibilitySourceId, ['state']);
    return state.status === 'value' && item.visibleStates.includes(String(state.value));
  });
  const minimum = 150 * textScale, gap = points(props.spacing);
  const grid = useFoldedGrid(ref, { minimum, maxColumns: props.maxColumns, gap, spans: shown.map(() => 1),
    fill: props.shortRow === 'share', follows: props.fold === 'page' });
  return <div ref={ref} className="sh-grid sh-room-grid" role="group" aria-label={title} data-equal={props.equalRowHeights ? '' : undefined}
    style={{ '--min': `${minimum}px`, '--max': props.maxColumns, '--gap': `${gap}px`, gridTemplateColumns: grid.template } as CSSProperties}>
    {shown.map((item, at) => <div key={item.id} className={`sh-tile sh-anchored ${item.fill ? 'sh-lit' : ''}`} role="group" aria-label={item.title}
      style={{ ...(item.fill ? { '--fill': item.fill, '--glyph': '#fff' } : {}), ...lineStyle(grid.lines?.[at]) } as CSSProperties}>
      <span className="sh-tile-glyph"><Glyph symbol={{ name: item.icon }} size={24}/></span>
      <span className="sh-tile-title sh-two-lines">{item.title}</span>
    </div>)}
  </div>;
}

/** The options as a segmented choice, none selected: the app waits for the device's state before it selects one. */
function Segments({ node }: { node: NodeOf<'room-device-control'> | HumidifierChoiceControlNode }) {
  return <span className="sh-segments" role="radiogroup" aria-label={node.title}>
    {node.props.options?.map(option => <span key={option.value} role="radio" aria-checked={false}>{option.label}</span>)}
  </span>;
}

/** The projected Choice uses the same preview face as the historical device control. */
export function DeviceChoice({ node }: { node: NodeOf<'room-device-control'> | HumidifierChoiceControlNode }) {
  const footnote = node.props.labels.footnote;
  return <div className="sh-device"><strong className="sh-device-title">{node.title}</strong><Segments node={node}/>
    {footnote && <p className="sh-device-footnote">{footnote}</p>}</div>;
}
function HumidifierPower({ node }: { node: NodeOf<'room-device-control'> }) {
  const device = useDevice(node.binding.sourceId);
  const on = device.flag('powerOn');
  const enabled = device.phase === 'ready' && device.flag('canTogglePower');
  const label = device.phase === 'loading' ? node.props.labels.loading
    : device.phase === 'unavailable' ? node.props.labels.unavailable
      : on ? node.props.labels.off : node.props.labels.on;
  const fault = device.text('fault');
  const sharedFault = node.props.faultFeedback === 'shared';
  const faultMessage = fault === 'tank' ? node.props.labels.tankFault : fault === 'water' ? node.props.labels.waterFault : undefined;
  const message = device.phase === 'loading' ? node.props.labels.loading
    : !sharedFault && faultMessage ? faultMessage
      : device.phase === 'unavailable' ? node.props.labels.unavailable : null;
  return <div className="sh-device sh-device-power">
    <UseButton className="sh-device-power-capsule" label={label} disabled={!enabled} onPress={() => {}}>
      <Glyph symbol={{ name: 'power' }} size={18}/><span>{label}</span>
    </UseButton>
    {message && <p className="sh-device-footnote" role="status">{message}</p>}
  </div>;
}

export function HumidifierInfo({ node }: { node: NodeOf<'room-device-control'> | HumidifierInfoStatusPillNode }) {
  const info = node.type === 'status-pill' ? node.binding.info : node.props.info;
  const { labels } = node.props;
  const device = useDevice(node.binding.sourceId);
  const loading = device.phase === 'loading';
  const reading = !loading && info ? device.get<HumidifierInfoReadings>('info')?.[info] : undefined;
  const tone = loading ? 'neutral' : reading?.tone ?? 'unavailable';
  const fault = device.text('fault');
  const faultMessage = fault === 'tank' ? labels.tankFault : fault === 'water' ? labels.waterFault : undefined;
  const feedback = !loading && node.props.faultFeedback !== 'shared' ? faultMessage : undefined;
  return <>
    <div className="sh-pill" role="group" aria-label={node.title}>
      <div className={`sh-tone-${tone}`} aria-hidden="true"><Glyph symbol={node.icon} size={18}/></div>
      <strong>{node.title}</strong>
      <span>{loading ? labels.loading : reading?.text ?? labels.unavailable}</span>
    </div>
    {feedback && <p className="sh-device-footnote" role="status">{feedback}</p>}
  </>;
}

export function HumidifierFaultNotice({ node }: { node: NodeOf<'room-device-control'> | Extract<NodeOf<'inline-alert'>, { binding: { projection: 'humidifier-fault@1' } }> }) {
  const device = useDevice(node.binding.sourceId);
  if (device.phase === 'loading') return null;
  const fault = device.text('fault');
  const message = fault === 'tank' ? node.props.labels.tankFault : fault === 'water' ? node.props.labels.waterFault : undefined;
  return message ? <p className="sh-device-footnote sh-device-fault-notice" role="note">{message}</p> : null;
}

/** The Timer face mirrors source state without sending a raw command from Preview. */
export function HumidifierTimer({ node }: { node: NodeOf<'room-device-control'> | HumidifierTimerControlNode }) {
  const { labels, faultFeedback } = node.props;
  const { mode } = useRender();
  const device = useDevice(node.binding.sourceId);
  const loading = device.phase === 'loading';
  if (mode === 'use' && !loading && !device.flag('powerOn')) return null;
  const minutes = device.number('timerMinutes') ?? 0;
  const value = minutes === 0 ? labels.off : formatDuration('compact', 'minutes', minutes);
  const fault = device.text('fault');
  const notice = fault === 'tank' ? labels.tankFault : fault === 'water' ? labels.waterFault : undefined;
  const feedback = loading ? labels.loading : faultFeedback !== 'shared' && notice ? notice
    : device.phase === 'unavailable' || !device.flag('timerAvailable') ? labels.unavailable : undefined;
  return <div className="sh-control sh-control-row" role="group" aria-label={node.title}>
    <span className="sh-row-primary">{node.title}</span>
    <span className="sh-stepper"><span aria-hidden="true"><Minus size={16}/></span>
      <output>{value}</output><span aria-hidden="true"><Plus size={16}/></span></span>
    {feedback && <span className="sh-row-value">{feedback}</span>}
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
    case 'humidifier-mist': case 'humidifier-target': return <HumidifierDialPreview
      node={node} sourceId={node.binding.sourceId} command={props.control === 'humidifier-mist' ? 'mist' : 'target-humidity'}
      labels={props.labels} faultFeedback={props.faultFeedback}
      presentation={props.presentation?.type === 'section-heading' ? props.presentation : undefined}/>;
    case 'humidifier-fault-notice': return <HumidifierFaultNotice node={node}/>;
    case 'humidifier-timer': return <HumidifierTimer node={node}/>;
    case 'humidifier-info': return <HumidifierInfo node={node}/>;
    case 'fan-timer': return <div className="sh-device"><strong className="sh-device-title">{node.title}</strong><Segments node={node}/>
      <span className="sh-primary-button" aria-hidden="true">{props.options?.find(option => option.value === String(props.initialMinutes ?? 30))?.actionLabel ?? props.labels.action}</span>{footnote}</div>;
    default: return <DeviceChoice node={node}/>;
  }
}
