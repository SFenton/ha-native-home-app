import type { CSSProperties } from 'react';
import { useRef } from 'react';
import { useRender } from '../../render-context';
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
function Segments({ node }: { node: NodeOf<'room-device-control'> }) {
  return <span className="sh-segments" role="radiogroup" aria-label={node.title}>
    {node.props.options.map(option => <span key={option.value} role="radio" aria-checked={false}>{option.label}</span>)}
  </span>;
}

/**
 * `room-device-control`: one configured control of a room device (`UKServerUIRoomDeviceAtom`). Options draw as a segmented
 * choice under the title, and power and lock controls as a glass tile.
 */
export function RoomDeviceControlNode({ node }: { node: NodeOf<'room-device-control'> }) {
  const { props } = node;
  switch (props.control) {
    case 'fan-power': case 'fan-lock': case 'fan-room': case 'grill-detail':
      return <div className="sh-tile" role="group" aria-label={node.title}><span className="sh-tile-glyph"><Glyph symbol={node.icon} size={24}/></span>
        <span className="sh-tile-title">{node.title}</span><span className="sh-tile-line">{props.labels.off}</span></div>;
    case 'fan-timer': return <div className="sh-device"><strong className="sh-device-title">{node.title}</strong><Segments node={node}/>
      <span className="sh-primary-button" aria-hidden="true">{props.options.find(option => option.value === String(props.initialMinutes ?? 30))?.actionLabel ?? props.labels.action}</span>
      {props.labels.footnote && <p className="sh-device-footnote">{props.labels.footnote}</p>}</div>;
  }
}
