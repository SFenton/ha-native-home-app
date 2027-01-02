import type { CompositionDocument } from '../../shared/composition/schema';
import type { SurfaceButton, SurfaceControls } from '../../shared/composition/surface-controls';
import { houseFrom, type House } from '../projections';

export const mapctlScenarios = ['default', 'row-of-three', 'column-of-two', 'flip-horizontal', 'flip-vertical', 'flip-both', 'more'] as const;
export type MapctlScenario = typeof mapctlScenarios[number];
const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' }) as SurfaceButton['icon'];
const button = (id: string, label: string, name: string, action: SurfaceButton['action'] = { type: 'call-service', domain: 'light', service: 'toggle', target: { entity_id: { type: 'literal', value: 'light.demo_kitchen' } } }): SurfaceButton => ({ id, icon: symbol(name), label, action });
const reset = button('reset', 'Reset View', 'arrow.counterclockwise', { type: 'surface', command: 'reset-view' });
const zoom = button('zoom', 'Zoom In', 'plus', { type: 'surface', command: 'zoom-in' });
export function pictureSurfaceStory(base: CompositionDocument, scenario: MapctlScenario = 'default'): { document: CompositionDocument; house: House } {
  const document = structuredClone(base), flipHorizontal = scenario === 'flip-horizontal' || scenario === 'flip-both', flipVertical = scenario === 'flip-vertical' || scenario === 'flip-both';
  const controls: SurfaceControls = scenario === 'more' ? [{ corner: 'top-leading', axis: 'row', buttons: [reset, zoom, button('a', 'A', 'star'), button('b', 'B', 'moon')] }, { corner: 'top-trailing', axis: 'row', buttons: [button('c', 'C', 'sun'), button('d', 'D', 'heart'), button('e', 'E', 'bell'), button('f', 'F', 'leaf')] }] : scenario === 'row-of-three' ? [{ corner: 'top-trailing', axis: 'row', buttons: [reset, zoom, button('light', 'Light', 'lightbulb')] }] : scenario === 'column-of-two' ? [{ corner: 'bottom-leading', axis: 'column', buttons: [reset, zoom] }] : [ { corner: 'top-trailing', axis: 'column', buttons: [reset] } ];
  const source = { id: 'surface-data', kind: 'ha-entity' as const, entityId: { type: 'literal' as const, value: 'sensor.demo_surface' } };
  document.dataSources.push(source);
  document.localState = [...(document.localState ?? []), { id: 'zones', type: 'list', item: { kind: 'object', fields: { rect: { shape: { kind: 'array', of: { kind: 'number' } } }, frameId: { shape: { kind: 'string' } } } }, maxItems: 1, initial: [] }];
  const read = (field: string) => ({ type: 'read' as const, from: { type: 'source' as const, sourceId: source.id, path: ['attributes', field] }, as: 'list' as const, missing: 'unavailable' as const });
  document.pages[0] = { ...document.pages[0], components: [{ id: 'demo-map', title: 'Picture Surface', type: 'picture-surface', layout: { span: 1 }, props: { size: { type: 'height', points: 400 }, label: { type: 'literal', value: 'Main Floor map' }, contentAspect: { type: 'literal', value: 2 }, layers: [{ id: 'rooms', kind: 'regions', items: read('regions'), style: { stroke: { type: 'solid-rgb', red: 143, green: 214, blue: 255 }, strokeWidth: 2, fill: { type: 'rgba', red: 70, green: 110, blue: 140, alpha: .3 } }, showsLabel: true }], selection: { mode: 'single', stateId: 'zones' }, ...(flipHorizontal || flipVertical ? { orientation: { rotationDegrees: 0 as const, flipHorizontal, flipVertical } } : {}), panZoom: { minScale: 1, maxScale: 10 }, controls, loadingText: 'Loading', unavailableText: 'Unavailable' } }] };
  return { document, house: houseFrom({ states: [{ entityId: source.entityId.value, name: 'Surface', state: 'ready', attributes: { regions: [{ id: 'one', label: 'Room A', polygons: [[[.08, .08], [.45, .08], [.45, .45], [.08, .45]]] }, { id: 'two', label: 'Room B', polygons: [[[.55, .08], [.92, .08], [.92, .45], [.55, .45]]] }] } }] }) };
}
export const mapctlStory = pictureSurfaceStory;
