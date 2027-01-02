import { bodyNodes } from '../../../shared/composition/components';
import { useSyncExternalStore } from 'react';
import { nodeIsShown } from '../../evaluate';
import { useRender } from '../../render-context';
import { Children } from '../Children';
import type { NodeOf } from '../shared';
import { CarouselTrack } from './Track';
import { spacePoints } from '../../../shared/composition/stack-layout';

export function CarouselNode({ node }: { node: NodeOf<'carousel'> }) {
  const context = useRender();
  const shown = node.children.filter(child => context.mode === 'edit' || nodeIsShown(child, context.env, context.previous.get(child.id)));
  const selection = useSyncExternalStore(context.store.subscribe, () => context.store.get(), () => undefined);
  const selected = selection?.startsWith('node:') ? selection.slice(5) : undefined;
  const id = selected && shown.find(child => bodyNodes(child).some(inner => inner.id === selected))?.id;
  return <CarouselTrack presentation={node.props} gap={spacePoints(node.props.spacing)} label={node.title} ids={shown.map(child => child.id)} selected={id} staticPages>
    {shown.map(child => <Children key={child.id} nodes={[child]} owner={`node:${node.id}`}/>)}
  </CarouselTrack>;
}
