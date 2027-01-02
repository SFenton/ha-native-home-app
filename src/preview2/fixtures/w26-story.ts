import type { CompositionDocument, CompositionNode } from '../../shared/composition/schema';
import { createCompositionDocument, createCompositionPage } from '../../shared/composition/workspace';
import { weatherSummary, templatePreview } from '../../shared/composition/templates';
import { deleteNode } from '../../workspace2/nodeActions';
import { previewSources } from '../component-library';
import { evaluatePipeline } from '../../shared/composition/pipeline';
import { demoLive } from '../../workspace2/data/samples';
import { houseFrom, type House } from '../projections';
import type { RecordsAnswer } from '../flow-records';
import { MULTICOLOR_SYMBOLS } from '../symbols/multicolor';
import home from './home-domains.json';

const literal = (value: string) => ({ type: 'literal' as const, value });
const symbol = (name: string) => ({ type: 'sf-symbol' as const, name, rendering: 'canonical' as const, unavailable: 'fallback' as const });
const space = (name: 'xs' | 's' | 'm' | 'l') => ({ type: 'token' as const, name });
const layout = { span: 1 };
const text = (id: string, value: string, style: 'body' | 'headline' | 'caption2' = 'body'): CompositionNode => ({ id, title: value, type: 'text', layout, props: { value: literal(value), style, unavailableText: 'Unavailable' } });
const stack = (id: string, children: CompositionNode[], axis: 'horizontal' | 'vertical' = 'vertical'): CompositionNode => ({ id, title: id, type: 'stack', layout, props: { axis, spacing: space('s'), align: 'center' }, children });
const tile = (id: string, title: string, icon: string): CompositionNode => ({ id, title, type: 'navigation-tile', layout, icon: symbol(icon), props: { selected: 'navigation-path', subtitle: literal(title) }, action: { type: 'push', pageId: 'page-other', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' } });
const grid = (id: string, children: CompositionNode[]): CompositionNode => ({ id, title: 'Grid', type: 'tile-grid', layout, props: { minimum: 'tile@1', minimumColumns: 2, maxColumns: 2, spacing: space('s'), equalRowHeights: true, shortRow: 'leading', fold: 'page' }, children });
const row = (id: string, title: string, value: string): CompositionNode => ({ id, title, type: 'row', layout, props: { primary: literal(title), secondary: literal(''), value: literal(value), accessory: 'none', loadingText: 'Loading', unavailableText: 'Unavailable' } });
const symbols = (): CompositionNode => { const entries = Object.keys(MULTICOLOR_SYMBOLS).map((name, index) => stack(`condition-${index}`, [
  { id: `glyph-${index}`, title: name, type: 'symbol', layout, props: { name: symbol(name), size: { points: 38 }, rendering: 'multicolor', trim: 'leading' }, a11y: { element: 'image', label: literal(name) } },
  text(`label-${index}`, name.replace('.fill', '').replaceAll('.', ' '), 'caption2'),
])); return stack('conditions', Array.from({ length: Math.ceil(entries.length / 4) }, (_, index) => stack(`condition-row-${index}`, entries.slice(index * 4, index * 4 + 4), 'horizontal'))); };
export function w26Story(scene: string, status = true): { document: CompositionDocument; house: House; records?: (id: string) => RecordsAnswer } {
  let document = createCompositionDocument('w26');
  let house: House = houseFrom({ states: [] });
  if (scene === 'weather') {
    const preview = templatePreview(weatherSummary);
    document = preview.document;
    if (!status) document = deleteNode(document, ['componentLibrary', 0, 'node', 'children', 1]);
    house = houseFrom({ states: [...preview.states] });
    const sources = previewSources(document), clock = { now: '2026-11-12T12:00:00', utcOffsetMinutes: 0, timeZone: 'UTC' };
    const answers = new Map(sources.flatMap(source => {
      if (source.kind !== 'model' || source.model !== 'pipeline@1' || source.inputs.request.type !== 'ha-subscription') return [];
      const result = evaluatePipeline(source.inputs, demoLive(source.inputs.request, '2026-11-12', 12), { clock });
      return result.status === 'ok' ? [[source.id, result.output] as const] : [];
    }));
    const states = new Map<string, typeof preview.states[number]>();
    for (const state of preview.states) if (!states.has(state.entityId)) states.set(state.entityId, state);
    house = { states, flowAnswer: id => answers.has(id) ? { status: 'value', output: answers.get(id)! } : undefined };
    return { document, house, records: id => { const value = answers.get(id); return Array.isArray(value) ? { state: 'ready', records: value } : { state: 'loading', records: [] }; } };
  }
  document.pages[0].title = 'Carousel';
  document.pages.push({ ...createCompositionPage('page-other'), title: 'Details' });
  if (scene === 'heterogeneous') document.pages[0].components = [{ id: 'mixed', title: 'Mixed pages', type: 'carousel', layout, props: { sizing: { type: 'page' }, spacing: space('s'), snap: 'page', indicator: 'pill-dots', label: 'Mixed pages' }, children: [grid('mixed-grid', [tile('tile-one', 'Living Room', 'lightbulb'), tile('tile-two', 'Kitchen', 'switch.2'), tile('tile-three', 'Bedroom', 'bed.double'), tile('tile-four', 'Office', 'desktopcomputer')]), stack('mixed-second', [row('readout', 'Temperature', '72°'), row('readout-two', 'Humidity', '60%')])] }];
  if (scene === 'peek') document.pages[0].components = [{ id: 'peek', title: 'Peek', type: 'carousel', layout, props: { sizing: { type: 'count', compact: 2, regular: 2 }, spacing: space('s'), snap: 'page', peek: 32, indicator: 'pill-dots', label: 'Peek' }, children: [tile('peek-one', 'Living Room', 'lightbulb'), tile('peek-two', 'Kitchen', 'switch.2'), tile('peek-three', 'Bedroom', 'bed.double'), tile('peek-four', 'Office', 'desktopcomputer')] }];
  if (scene === 'symbols') {
    const modal = (home.document.modals as any[]).find(item => item.id === 'hc-weather-sheet');
    if (modal) document.modals = [{ ...structuredClone(modal), id: 'w26-symbols', title: 'Conditions', presentation: { ...modal.presentation, appearance: 'system' }, components: [symbols()] }];
    document.pages[0].components = [text('symbols-link', 'Conditions')];
  }
  if (scene === 'modal') {
    const modal = (home.document.modals as any[]).find(item => item.id === 'hc-weather-sheet');
    if (modal) document.modals = [{ ...structuredClone(modal), id: 'w26-modal', title: 'Weather', components: [symbols()] }];
    document.pages[0].components = [text('modal-link', 'Weather modal')];
  }
  return { document, house };
}
