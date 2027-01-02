import { Glyph, type NodeOf } from '../shared';

/** The options as a segmented choice, none selected: the app waits for the device's state before it selects one. */
function Segments({ node }: { node: NodeOf<'room-device-control'> }) {
  return <span className="sh-segments" role="radiogroup" aria-label={node.title}>
    {node.props.options.map(option => <span key={option.value} role="radio" aria-checked={false}>{option.label}</span>)}
  </span>;
}

/** `room-device-control`: one configured control of a room device. */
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
