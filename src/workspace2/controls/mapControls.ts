import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import type { CompositionDocument } from '../../shared/composition/schema';
import type { SurfaceButton, SurfaceControls, SurfaceCorner } from '../../shared/composition/surface-controls';
import type { PictureSurface } from '../../shared/composition/picture-surface';

export interface MapNode { node: Extract<import('../../shared/composition/schema').CompositionNode, { type: 'picture-surface' }>; primitive: PictureSurface; primitivePath: EditorPath }
export function mapNodeAt(document: CompositionDocument, path: EditorPath): MapNode | undefined {
  const node = valueAt(document, path) as MapNode['node'] | undefined;
  return node?.type === 'picture-surface' ? { node, primitive: node.props, primitivePath: [...path, 'props'] } : undefined;
}
export const groupsOf = (map: MapNode): SurfaceControls => map.primitive.controls ?? [];
export const withGroups = (document: CompositionDocument, map: MapNode, controls: SurfaceControls): CompositionDocument => replaceAt(document, [...map.primitivePath, 'controls'], controls);
export const labelWords = (button: SurfaceButton): string => typeof button.label === 'string' ? button.label : 'Follows a rule';
export function doesWords(button: SurfaceButton): string {
  const action = button.action;
  return action.type === 'surface' ? action.command.replace(/-/g, ' ') : action.type === 'call-service' ? `${action.domain}.${action.service}` : 'Opens a page or sheet';
}
export type NewKind = 'surface' | 'service' | 'page';
export const idBase: Record<NewKind, string> = { surface: 'command', service: 'service', page: 'page' };
export function newButton(kind: NewKind, document: CompositionDocument, id: string): SurfaceButton {
  const icon = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
  if (kind === 'surface') return { id, icon: icon('arrow.counterclockwise'), label: 'Reset View', action: { type: 'surface', command: 'reset-view' } };
  if (kind === 'service') return { id, icon: icon('bolt.fill'), label: 'Button', action: { type: 'call-service', domain: 'light', service: 'toggle' } };
  return { id, icon: icon('arrow.right'), label: 'Open Page', action: { type: 'push', pageId: document.pages[1]?.id ?? document.pages[0].id, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } };
}
export const cornerOrder: readonly SurfaceCorner[] = ['top-leading', 'top-trailing', 'bottom-leading', 'bottom-trailing'];
