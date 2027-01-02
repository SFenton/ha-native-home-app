import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { operandBase, predicateBase, visibilityFields } from './expression';
import { httpRequestRef } from './http-request';
import { text, textValue, symbolSlot } from './slots';
import { surfaceControlsSchema, surfaceOrientationSchema } from './surface-controls';
import { compositionActionSchema, ruledInk } from './schema';
import { operandKind } from './expression';
import { isAssignable, objectOf, arrayOf, STRING, NUMBER } from './pipeline/shape';
import { validateSurfaceControls } from './surface-controls';
import type { CompositionIssue } from './json';

const object = z.strictObject;
const ink = z.lazy(() => ruledInk);
const action = z.lazy(() => compositionActionSchema);
const width = z.number().min(0.5).max(12);
const dash = z.tuple([z.number().min(1).max(64), z.number().min(1).max(64)]);
const style = object({ fill: ink.optional(), stroke: ink.optional(), strokeWidth: width.optional(), dash: dash.optional(), hatch: object({ ink, spacing: z.number().min(3).max(32) }).optional() });
const base = { id, items: operandBase, ...visibilityFields };
const layer = z.discriminatedUnion('kind', [
  object({ ...base, kind: z.literal('regions'), style, selected: operandBase.optional(), selectedStyle: style.optional(), badge: z.discriminatedUnion('type', [object({ type: z.literal('selection-order') }), object({ type: z.literal('value'), value: operandBase })]).optional(), showsLabel: z.boolean().optional(), tapEnabledWhen: predicateBase.optional(), onRegionTap: action.optional() }),
  object({ ...base, kind: z.literal('paths'), style: object({ stroke: ink, strokeWidth: width, dash: dash.optional(), opacity: z.number().min(0).max(1).optional() }) }),
  object({ ...base, kind: z.literal('pins'), style: object({ symbol: symbolSlot.optional(), tint: ink, disc: ink.optional(), halo: ink.optional(), size: z.number().min(8).max(64) }) }),
]);
export const pictureSurfaceProps = object({
  size: z.discriminatedUnion('type', [object({ type: z.literal('height'), points: z.number().int().min(120).max(900) }), object({ type: z.literal('ratio'), value: z.number().min(.25).max(4) })]),
  label: textValue(240, false),
  image: z.union([object({ type: z.literal('entity-picture'), sourceId: id.optional(), entity: operandBase.optional(), revision: operandBase.optional(), refreshSeconds: z.number().int().min(2).max(3600).optional() }), httpRequestRef.extend({ refreshSeconds: z.number().int().min(2).max(3600).optional() })]).optional(),
  contentAspect: operandBase.optional(), background: ink.optional(), corner: z.enum(['card', 'none']).optional(), orientation: surfaceOrientationSchema.optional(),
  panZoom: object({ minScale: z.number().min(1).max(10), maxScale: z.number().min(1).max(10) }).optional(), layers: z.array(layer).max(8),
  selection: object({ mode: z.enum(['none', 'single', 'multi']), stateId: id, editable: operandBase.optional(), minimumSize: operandBase.optional(), frameId: operandBase.optional(), style: object({ fill: ink.optional(), stroke: ink.optional(), strokeWidth: width.optional() }).optional(), onZonesChange: action.optional() }).optional(),
  controls: surfaceControlsSchema.optional(), loadingText: text(240), unavailableText: text(240), unavailableWhen: predicateBase.optional(), dimmedWhen: predicateBase.optional(),
});
export type PictureSurface = z.infer<typeof pictureSurfaceProps>;
export type SurfaceLayer = PictureSurface['layers'][number];
export const zoneShape = objectOf({ rect: arrayOf(NUMBER), frameId: STRING });
export function pictureSurfaceIssues(props: PictureSurface, at: string, add: (code: CompositionIssue['code'], path: string) => void, field?: { type: string; item?: import('./pipeline/shape').Shape; maxItems?: number }) {
  if (!props.image && !props.contentAspect) add('missing_required', `${at}/contentAspect`);
  if (!props.image && !props.layers.length && !props.selection) add('missing_required', `${at}/layers`);
  if (props.image?.type === 'entity-picture') {
    if (props.image.sourceId && props.image.entity) add('invalid_combination', `${at}/image/entity`);
    if (!props.image.sourceId && !props.image.entity) add('missing_required', `${at}/image/sourceId`);
  }
  if (props.panZoom && props.panZoom.minScale >= props.panZoom.maxScale) add('invalid_value', `${at}/panZoom/maxScale`);
  const type = (value: import('./expression').Operand | undefined, at: string, expected: 'structure' | 'number' | 'string', scalar = false) => {
    if (!value) return;
    const found = operandKind(value);
    if (found && (scalar ? found === 'structure' : found !== expected)) add('binding_type', at);
  };
  type(props.contentAspect, `${at}/contentAspect`, 'number');
  if (props.image?.type === 'entity-picture') { type(props.image.entity, `${at}/image/entity`, 'string'); type(props.image.revision, `${at}/image/revision`, 'string', true); }
  const ids = new Set<string>();
  props.layers.forEach((layer, i) => {
    const p = `${at}/layers/${i}`;
    if (ids.has(layer.id)) add('duplicate_id', `${p}/id`); ids.add(layer.id);
    type(layer.items, `${p}/items`, 'structure');
    if (layer.kind !== 'regions') return;
    type(layer.selected, `${p}/selected`, 'structure');
    if (layer.selectedStyle && !layer.selected) add('invalid_combination', `${p}/selectedStyle`);
    if (layer.badge?.type === 'selection-order' && !layer.selected) add('invalid_combination', `${p}/badge`);
    if (layer.tapEnabledWhen && !layer.onRegionTap) add('invalid_combination', `${p}/tapEnabledWhen`);
    const style = { ...layer.style, ...layer.selectedStyle };
    if (style.dash && !style.stroke) add('invalid_combination', `${p}/${layer.selectedStyle?.dash ? 'selectedStyle/dash' : 'style/dash'}`);
  });
  if (props.selection) {
    const selection = props.selection, p = `${at}/selection`;
    if (!field) add('invalid_reference', `${p}/stateId`);
    else if (field.type !== 'list' || !field.item || !isAssignable(field.item, zoneShape)) add('binding_type', `${p}/stateId`);
    else if (selection.mode === 'single' && field.maxItems !== 1) add('invalid_combination', `${p}/mode`);
    type(selection.editable, `${p}/editable`, 'structure'); type(selection.minimumSize, `${p}/minimumSize`, 'structure'); type(selection.frameId, `${p}/frameId`, 'string', true);
    if (selection.mode === 'none' && selection.onZonesChange) add('invalid_combination', `${p}/onZonesChange`);
  }
  if (props.controls) {
    const support = { surface: [...(props.panZoom ? ['reset-view', 'zoom-in', 'zoom-out'] : []), ...(props.selection && props.selection.mode !== 'none' ? ['toggle-draw', 'clear-zones'] : [])], navigation: ['push', 'present', 'select-tab', 'dismiss-then-push'] };
    validateSurfaceControls(props.controls, support, at, add);
    if (props.controls.flatMap(group => group.buttons).length > 8) add('limit_exceeded', `${at}/controls`);
  }
}
