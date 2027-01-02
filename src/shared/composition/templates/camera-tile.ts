import { defineTemplate, literal, symbol, token, points, insets } from './parts';
import type { CompositionNode } from '../schema';

const source = 'stream';
const node = (id: string, type: string, props: object, extra = {}): CompositionNode => ({ id, title: id, type, layout: { span: 1 }, props, ...extra } as CompositionNode);
const phase = { type: 'read' as const, from: { type: 'source' as const, sourceId: source, path: ['phase'] }, as: 'string' as const, missing: 'unavailable' as const };
export const cameraTile = defineTemplate({
  id: 'camera-tile', category: 'cameras', name: 'Camera Tile', description: 'A generic video tile with a companion viewer sheet.', glyph: 'video', accepts: ['camera'], quickAdd: ['camera'],
  companion: { param: 'opens', templateId: 'camera-viewer' }, styles: [], sample: { entityId: 'camera.example_feed', name: 'Camera', states: ['idle', 'streaming', 'unavailable'] },
  questions: [
    { param: 'camera', kind: 'entity-id', label: 'Camera', role: 'entity', fields: [{ source, field: 'inputs/entityId/value' }] },
    { param: 'name', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'caption', field: 'props/value/value' }] },
    { param: 'opens', kind: 'value', label: 'Viewer sheet', role: 'option', fields: [{ node: 'root', field: 'action/type' }] },
  ],
  entry: { id: 'camera-tile', name: 'Camera Tile', sources: [{ id: source, kind: 'model', model: 'stream@1', inputs: { entityId: literal('camera.example_feed'), transports: [{ type: 'hls' }, { type: 'mjpeg' }] } }],
    node: node('root', 'stack', { axis: 'vertical', spacing: token('xs') }, { a11y: { element: 'group', role: 'button', label: literal('Camera') }, action: { type: 'back' }, children: [
      node('overlay', 'overlay', { anchors: [{ childId: 'caption-bar', anchor: 'bottom-leading', inset: points(8), width: 'fill' }] }, { children: [
        node('video', 'video', { sourceId: source, aspect: 'card', fit: 'cover', corner: 'card' }),
        node('caption-bar', 'stack', { axis: 'vertical', spacing: token('xs'), padding: insets(8, 10), surface: { type: 'fill', radius: points(14), fill: { type: 'rgba', red: 0, green: 0, blue: 0, alpha: 0.6 } } }, { children: [
          node('caption', 'text', { value: literal('Camera'), style: 'body', unavailableText: 'Camera' }),
          node('phase', 'text', { value: phase, style: 'footnote', unavailableText: 'Unavailable' }),
        ] }),
      ] }),
    ] }) },
});
