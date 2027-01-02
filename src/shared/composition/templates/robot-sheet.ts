import type { CompositionNode } from '../schema';
import { defineTemplate, entitySource, literal, SOURCE, symbol } from './parts';
import { robotControls, robotStyle } from './robot-card';

const EXAMPLE = 'vacuum.example_robot';
const node = (id: string, type: string, props: object, extra = {}): CompositionNode => ({ id, title: id, type, layout: { span: 1 }, props, ...extra } as CompositionNode);
export const robotSheet = defineTemplate({
  id: 'robot-sheet', category: 'cleaning', name: 'Robot Sheet', description: 'Generic robot controls and a removable picture surface.', glyph: 'robotic.vacuum', accepts: ['vacuum'], quickAdd: [], styles: [robotStyle], sample: { entityId: EXAMPLE, name: 'Robot', states: ['docked', 'cleaning', 'paused', 'returning', 'error', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Robot', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, { node: 'tile', field: 'binding/entityId' }, { node: 'tile', field: 'props/discs/0/action/cases/0/then/target/entity_id/value' }, { node: 'tile', field: 'props/discs/0/action/otherwise/target/entity_id/value' }, { node: 'tile', field: 'props/discs/1/action/target/entity_id/value' }, { node: 'fan', field: 'props/options/0/action/target/entity_id/value' }, { node: 'fan', field: 'props/options/1/action/target/entity_id/value' }, { node: 'fan', field: 'props/optionsFrom/action/target/entity_id/value' }] },
    { param: 'image', kind: 'entity-id', label: 'Picture', role: 'entity', initial: ({ entityId }) => `image.${entityId.split('.')[1]}`, fields: [{ source: 'picture', field: 'entityId/value' }] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', fields: [{ node: 'root', field: 'title' }] },
  ],
  entry: { id: 'robot-sheet', name: 'Robot Sheet', sources: [entitySource(EXAMPLE), { id: 'picture', kind: 'ha-entity', entityId: literal('image.example_robot') }], node: node('root', 'stack', { axis: 'vertical', spacing: { type: 'token', name: 'm' } }, { children: [
    ...robotControls(), node('surface', 'picture-surface', { size: { type: 'height', points: 300 }, label: literal('Robot map'), image: { type: 'entity-picture', sourceId: 'picture' }, layers: [], panZoom: { minScale: 1, maxScale: 10 }, controls: [{ corner: 'top-trailing', axis: 'column', buttons: [{ id: 'reset', icon: symbol('arrow.counterclockwise'), label: 'Reset View', action: { type: 'surface', command: 'reset-view' } }] }], loadingText: 'Loading', unavailableText: 'Unavailable' }),
  ] }) },
});
