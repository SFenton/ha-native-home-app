import { CAMERA_PREVIEW_PROJECTION } from './camera';
import { expandDocument } from './components';
import { compositionChildren, type CompositionDocument, type CompositionNode } from './schema';
import { cameraStreamSources } from './video-edit';

type CameraTile = Extract<CompositionNode, { type: 'camera-tile' }>;
type StateTile = Extract<CompositionNode, { type: 'state-tile' }>;

export function authoredCameraTile({ type: _, props: { sourceId, openHint }, ...node }: CameraTile): StateTile {
  return { ...node, type: 'state-tile', binding: { sourceId, projection: CAMERA_PREVIEW_PROJECTION }, props: { openHint } };
}

export function cameraVideoSources(nodes: CompositionNode[]): string[] {
  return nodes.flatMap(node => node.type === 'video' ? [node.binding.sourceId]
    : node.type === 'camera-video' || node.type === 'camera-viewer' ? [node.props.sourceId] : cameraVideoSources(compositionChildren(node)));
}

/** A tile can only open a camera already mounted in a compatible sheet. */
export function cameraTileTargets(document: CompositionDocument) {
  const sources = cameraStreamSources(document);
  return expandDocument(document).modals.flatMap(modal => {
    const { width, height, appearance } = modal.presentation;
    if (width !== 'page' || height.type !== 'full' || appearance !== 'dark') return [];
    const shown = new Set(cameraVideoSources(modal.components));
    return sources.filter(source => shown.has(source.id)).map(source => ({
      key: JSON.stringify([source.id, modal.id]), title: modal.title, sourceId: source.id, entityId: source.inputs.entityId.value,
      action: { type: 'present', modalId: modal.id, arguments: {}, ifPresented: 'reject' } satisfies CameraTile['action'],
    }));
  });
}
