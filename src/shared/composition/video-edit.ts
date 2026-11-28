import { CAMERA_LIVE_PROJECTION } from './camera';
import type { CompositionDocument, CompositionNode, VideoNode } from './schema';

type LegacyVideo = Extract<CompositionNode, { type: 'camera-video' | 'camera-viewer' }>;
export type VideoControl = NonNullable<VideoNode['props']['controls']>[number];

export function authoredVideo({ props, ...node }: LegacyVideo): VideoNode {
  return { ...node, type: 'video', binding: { sourceId: props.sourceId, projection: CAMERA_LIVE_PROJECTION },
    props: 'controls' in props ? { controls: props.controls } : {} };
}

export function cameraStreamSources(document: CompositionDocument) {
  return document.dataSources.filter(source => source.kind === 'model' && source.model === 'camera-stream@1');
}
