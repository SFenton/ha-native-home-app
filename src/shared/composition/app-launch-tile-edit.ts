import { APP_LAUNCH_PROJECTION, appKeySchema } from './remote';
import type { CompositionDocument, CompositionNode } from './schema';

type Source = CompositionDocument['dataSources'][number];
type MediaRemote = Extract<Source, { model: 'media-remote@1' }>;
type RemoteControl = Extract<CompositionNode, { type: 'remote-control' }>;
type ActionTile = Extract<CompositionNode, { type: 'action-tile' }>;
export interface AppLaunchTarget { sourceId: string; key: string }

export function appLaunchSources(document: CompositionDocument): MediaRemote[] {
  return document.dataSources.filter(source => source.kind === 'model' && source.model === 'media-remote@1');
}

/** Undefined means the catalog is installed on the reader, not part of this document. */
export function appLaunchCatalog(document: CompositionDocument, remote: MediaRemote) {
  const provider = document.dataSources.find(source => source.id === remote.inputs.providerId);
  if (!provider) return undefined;
  if (provider.kind !== 'model' || provider.model !== 'media-remote-config@1') return [];
  return provider.inputs.apps.filter(app => appKeySchema.safeParse(app.title).success);
}

export function canSetAppLaunchTarget(document: CompositionDocument, { sourceId, key }: AppLaunchTarget): boolean {
  const source = appLaunchSources(document).find(item => item.id === sourceId);
  if (!source || !appKeySchema.safeParse(key).success) return false;
  const catalog = appLaunchCatalog(document, source);
  return catalog === undefined || catalog.filter(app => app.title === key).length === 1;
}

/** Keeps the same provider command and presentation, including its inline loading and failure copy. */
export function authoredAppLaunchTile({ type: _, binding, props, ...node }: RemoteControl): ActionTile | undefined {
  if (props.kind !== 'app') return undefined;
  const { kind: _kind, icon, ...appFace } = props;
  return { ...node, type: 'action-tile', icon, binding: { ...binding, projection: APP_LAUNCH_PROJECTION }, props: { appFace } };
}
