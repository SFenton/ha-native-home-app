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
const grid = (id: string, children: CompositionNode[]): CompositionNode => ({ id, title: 'Grid', type: 'tile-grid', layout, props: { minimum: 'tile@1', maxColumns: 4, spacing: space('s'), equalRowHeights: true, shortRow: 'leading', fold: 'page' }, children });
const card = (id: string, label: string, color: number): CompositionNode => ({ id, title: label, type: 'stack', layout, props: { axis: 'vertical', spacing: space('m'), padding: { top: { type: 'points', value: 60 }, bottom: { type: 'points', value: 60 }, leading: { type: 'points', value: 20 }, trailing: { type: 'points', value: 20 } }, surface: { type: 'fill', radius: { type: 'points', value: 20 }, fill: { type: 'solid-rgb', red: color, green: 70, blue: 160 } } }, children: [text(`${id}-text`, label, 'headline')] });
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
  if (scene === 'heterogeneous') document.pages[0].components = [{ id: 'mixed', title: 'Mixed pages', type: 'carousel', layout, props: { sizing: { type: 'page' }, spacing: space('s'), snap: 'page', indicator: 'pill-dots', label: 'Mixed pages' }, children: [grid('mixed-grid', [tile('tile-one', 'Lights', 'lightbulb'), tile('tile-two', 'Climate', 'thermometer'), tile('tile-three', 'Security', 'shield'), tile('tile-four', 'Cameras', 'video')]), stack('mixed-second', [tile('tile-five', 'Energy', 'bolt'), text('readout', 'Current usage: 2.4 kW', 'headline'), text('readout-two', 'Updated just now', 'caption2')])] }];
  if (scene === 'peek') document.pages[0].components = [{ id: 'peek', title: 'Peek', type: 'carousel', layout, props: { sizing: { type: 'page' }, spacing: space('s'), snap: 'page', peek: 32, indicator: 'pill-dots', label: 'Peek' }, children: [card('peek-one', 'Page 1', 35), card('peek-two', 'Page 2', 65), card('peek-three', 'Page 3', 95)] }];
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
