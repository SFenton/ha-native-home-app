import type { NodeOf } from './shared';
import { GlyphByName, Pressable, useOperand } from './shared';
import { useRender } from '../render-context';
import { useHttpCapture } from '../../workspace2/connections/api';

const ratios = { '1:1': '1 / 1', '4:3': '4 / 3', '3:2': '3 / 2', '16:9': '16 / 9', card: '1 / 0.78' } as const;
export function RemoteImageNode({ node }: { node: NodeOf<'remote-image'> }) {
  const { mode } = useRender();
  const label = useOperand(node.a11y.element === 'image' ? node.a11y.label : undefined, '', `${node.id}/label`);
  const hidden = node.a11y.element === 'hidden';
  const { image: sample } = useHttpCapture(node.props.image.requestId);
  const contents = <span role={hidden ? undefined : 'img'} aria-label={hidden ? undefined : label.text} aria-hidden={hidden ? true : undefined}
    style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%' }}>{sample ? <img alt="" src={sample} style={{ width: '100%', height: '100%', objectFit: node.props.fit }}/> : <GlyphByName name={node.props.placeholderSymbol} size={32}/>}</span>;
  return <Pressable action={node.action} className="sh-remote-image" label={node.action && !hidden ? label.text : undefined}
    style={{ aspectRatio: ratios[node.props.aspect], borderRadius: node.props.corner === 'card' ? 22 : 0, overflow: 'hidden', display: 'block', width: '100%', background: 'var(--sh-ground, #333)', objectFit: node.props.fit }}
    >{contents}{mode === 'edit' && <span hidden>{node.props.image.requestId}</span>}</Pressable>;
}
