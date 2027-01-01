import type { NodeOf } from './shared';
import { GlyphByName, useOperand } from './shared';
import { useRender } from '../render-context';
import { useEntityPicture, useHttpImage } from './live-image';
import type { HttpRequestRef } from '../../shared/composition/http-request';

const ratios = { '1:1': '1 / 1', '4:3': '4 / 3', '3:2': '3 / 2', '16:9': '16 / 9', card: '1 / 0.78' } as const;
export function VideoNode({ node }: { node: NodeOf<'video'> }) {
  const { env, sources, streamPhase } = useRender();
  const source = sources?.find(item => item.id === node.props.sourceId);
  const inputs = source?.kind === 'model' && source.model === 'stream@1' ? source.inputs : undefined;
  const entity = inputs?.poster?.type === 'entity-picture' ? inputs.poster.entityId.value : inputs?.entityId?.value;
  const picture = useEntityPicture(entity, inputs?.snapshotRefreshSeconds);
  const http = useHttpImage(inputs?.poster?.type === 'http-request' ? inputs.poster as HttpRequestRef : undefined, inputs?.snapshotRefreshSeconds);
  const url = inputs?.poster?.type === 'http-request' ? http : picture;
  const phase = env.read(node.props.sourceId, ['phase']);
  const hidden = node.a11y?.element !== 'image';
  const label = useOperand(node.a11y?.element === 'image' ? node.a11y.label : undefined, '', `${node.id}/label`);
  const aspect = node.props.aspect ?? 'source';
  const ratio = aspect === 'source' ? `${inputs?.aspectRatio ?? 16 / 9}` : ratios[aspect];
  return <div className="sh-video" data-title={node.title} role={hidden ? undefined : 'img'} aria-hidden={hidden ? true : undefined} aria-label={hidden ? undefined : label.text} data-phase={streamPhase ?? (phase.status === 'value' ? phase.value : 'loading')} style={{ aspectRatio: ratio, borderRadius: node.props.corner === 'none' ? 0 : 22, overflow: 'hidden', width: '100%', maxHeight: '100%', background: 'var(--sh-ground, #333)', display: 'grid', placeItems: 'center' }}>
    {url ? <img alt="" src={url} draggable={false} style={{ width: '100%', height: '100%', objectFit: node.props.fit ?? 'contain' }}/> : <GlyphByName name={node.props.placeholderSymbol ?? 'video'} size={32}/>}
  </div>;
}
