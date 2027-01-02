import { defineTemplate, literal, symbol, token } from './parts';
import type { CompositionNode } from '../schema';

const source = 'stream', recording = 'recording';
const node = (id: string, type: string, props: object, extra = {}): CompositionNode => ({ id, title: id, type, layout: { span: 1 }, props, ...extra } as CompositionNode);
const read = (path: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId: source, path: [path] }, as: 'string' as const, missing: 'unavailable' as const });
const bool = (path: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId: source, path: [path] }, as: 'boolean' as const, missing: 'unavailable' as const });
const player = (command: string) => ({ type: 'player' as const, sourceId: source, command });
const control = (id: string, title: string, icon: string, command: string, subtitle?: object) => node(id, 'bound-control', { kind: 'button', surface: 'tile', unavailableText: 'Unavailable', ...(subtitle ? { subtitle } : {}) }, { title, icon: symbol(icon), action: player(command) });
export const cameraViewer = defineTemplate({
  id: 'camera-viewer', category: 'cameras', name: 'Camera Viewer', description: 'A responsive generic video viewer with player controls.', glyph: 'video', accepts: ['camera'], quickAdd: [], styles: [], sheet: { title: 'Camera', icon: 'video', width: 'page' },
  sample: { entityId: 'camera.example_feed', name: 'Camera', states: ['idle', 'streaming', 'unavailable'] },
  questions: [
    { param: 'camera', kind: 'entity-id', label: 'Camera', role: 'entity', fields: [{ source, field: 'inputs/entityId/value' }] },
    { param: 'name', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'root', field: 'title' }] },
  ],
  entry: { id: 'camera-viewer', name: 'Camera Viewer', sources: [
    { id: source, kind: 'model', model: 'stream@1', inputs: { entityId: literal('camera.example_feed'), transports: [{ type: 'hls' }, { type: 'mjpeg' }] } },
    { id: recording, kind: 'ha-entity', entityId: literal('input_boolean.example_camera_recording') },
  ], node: node('root', 'stack', { axis: 'horizontal', spacing: token('m'), collapse: { to: 'vertical', when: ['accessibility-size', 'single-pane'] }, groups: [{ children: ['overlay'], grow: true }, { children: ['controls'], grow: true }] }, { children: [
    node('overlay', 'overlay', { anchors: [{ childId: 'status', anchor: 'top-leading', inset: token('m') }, { childId: 'retry', anchor: 'bottom-trailing', inset: token('m') }] }, { children: [
      node('video', 'video', { sourceId: source, aspect: 'source', fit: 'contain' }),
      node('status', 'status-pill', { value: read('phase'), detail: literal(''), tone: 'neutral', unavailableText: 'Unavailable' }, { icon: symbol('video') }),
      node('retry', 'primary-button', {}, { title: 'Retry', icon: symbol('arrow.clockwise'), action: player('retry'), visibleWhen: { type: 'in', value: read('phase'), in: [literal('snapshot'), literal('unavailable')] } }),
    ] }),
    node('controls', 'tile-grid', { minimum: 'tile@1', maxColumns: 2, spacing: token('m'), equalRowHeights: true, shortRow: 'share', fold: 'page' }, { children: [
      control('snapshot', 'Snapshot', 'camera', 'save-frame', read('snapshotState')),
      node('sound', 'bound-control', { kind: 'toggle', surface: 'tile', unavailableText: 'Unavailable', isOn: { type: 'compare', left: bool('muted'), op: 'eq', right: literal(false) } }, { title: 'Sound', icon: symbol('speaker.wave.2'), onAction: player('unmute'), offAction: player('mute') }),
      node('pip', 'bound-control', { kind: 'toggle', surface: 'tile', unavailableText: 'Unavailable', isOn: { type: 'compare', left: bool('pipActive'), op: 'eq', right: literal(true) } }, { title: 'PiP', icon: symbol('pip'), onAction: player('start-pip'), offAction: player('stop-pip'), visibleWhen: { type: 'compare', left: bool('pipAvailable'), op: 'eq', right: literal(true) } }),
      node('record', 'bound-control', { kind: 'toggle', surface: 'tile', unavailableText: 'Unavailable', isOn: { type: 'state', sourceId: recording, path: ['state'], in: ['on'] } }, { title: 'Record', icon: symbol('record.circle'), visibleWhen: { type: 'exists', value: { type: 'raw-state', sourceId: recording } }, whenUnknown: 'hide', onAction: { type: 'call-service', domain: 'script', service: 'turn_on', target: { entity_id: literal('script.example_camera_record') }, optimistic: [{ sourceId: recording, value: 'on', revertAfterSeconds: 5, failsOnTimeout: false }] }, offAction: { type: 'call-service', domain: 'script', service: 'turn_on', target: { entity_id: literal('script.example_camera_record') }, optimistic: [{ sourceId: recording, value: 'off', revertAfterSeconds: 5, failsOnTimeout: false }] } }),
    ] }),
  ] }) },
});
