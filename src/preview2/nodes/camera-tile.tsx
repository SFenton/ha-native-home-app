import { Pressable, type NodeOf } from './shared';
import { useRender } from '../render-context';
import { CameraPicture, cameraFace } from './camera-picture';

/**
 * `camera-tile` (`UKCameraTileView`): the camera's latest still, read through the Studio's server, with the name capsule bottom-left and a Snapshot mark.
 * The sim cannot stream, so it never says Live. Nothing else is drawn over the picture; "Opens the camera" is the accessibility hint only.
 */
export function CameraTileNode({ node }: { node: NodeOf<'camera-tile'> }) {
  return <CameraTileFace id={node.id} title={node.title} sourceId={node.props.sourceId} openHint={node.props.openHint} action={node.action}/>;
}

export function CameraTileFace({ id, title, sourceId, openHint, action }: {
  id: string; title: string; sourceId: string; openHint: string;
  action: Extract<NodeOf<'state-tile'>['action'], { type: 'present' }>;
}) {
  const { sources } = useRender();
  const hintId = `${id}-hint`;
  return <Pressable action={action} className="sh-cam-tile sh-pressable" label={`${title} camera`} describedBy={hintId}>
    <CameraPicture title={title} face={cameraFace(sources, sourceId)} size={44} className="sh-cam-picture"/>
    <span id={hintId} hidden>{openHint}</span>
  </Pressable>;
}
