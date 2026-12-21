import type { CompositionDocument } from '../../shared/composition/schema';
import type { NativeState } from '../../shared/native-state';
import { houseFrom, type House } from '../projections';
import deviceControls from './device-controls.json';

const range = { min: 0, max: 100, step: 1 };
const commit = { mode: 'live', intervalMs: 500, minDelta: 5 };
const ids = ['a', 'b', 'c', 'd'];
const entity = (id: string) => `light.demo_follow_${id}`;
const literal = (value: string | number) => ({ type: 'literal', value });
const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const read = (id: string) => ({ type: 'read', from: { type: 'source', sourceId: `follow-${id}`, path: ['brightnessPercent'] }, as: 'number', missing: 'unavailable' });
const action = (id: string) => ({
  type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: literal(entity(id)) },
  data: { type: 'object', fields: { brightness_pct: { type: 'control' } } },
});
const source = (id: string) => ({ id: `follow-${id}`, kind: 'model', model: 'home-light@1', inputs: { entityId: literal(entity(id)) } });
const tile = (id: string, title: string, follow?: unknown) => ({
  id: `follow-${id}`, title, type: 'state-tile', layout: { span: 1 }, icon: symbol('lightbulb'),
  binding: { entityId: entity(id), styleId: 'follow-light' },
  props: { swipe: { axis: 'horizontal', range, value: read(id), action: action(id), commit, label: 'brightness', format: '{value}%', ...(follow ? { follow } : {}) } },
});

export function followStory(): { document: CompositionDocument; house: House } {
  const document = structuredClone(deviceControls.document) as unknown as CompositionDocument;
  const page = document.pages[0];
  const follow = { mode: 'snap', display: 'mean', targets: ids.map(id => `follow-${id}`) };
  const slider = {
    id: 'follow-d', title: 'Light D', type: 'bound-control', layout: { span: 1 },
    props: { kind: 'slider', value: read('d'), range, commit, unavailableText: 'Unavailable' }, action: action('d'),
  };
  document.pages = [{ ...page, id: 'page-follow', title: 'Continuous controls', components: [
    tile('group', 'All Lights', follow), tile('a', 'Light A'), tile('b', 'Light B'), tile('c', 'Light C'), slider,
  ] as unknown as CompositionDocument['pages'][number]['components'] }];
  document.navigation = { ...document.navigation, initialPageId: 'page-follow', initialTabId: null, tabs: [] };
  document.dataSources = ['group', ...ids].map(source) as unknown as CompositionDocument['dataSources'];
  document.stateStyles = { type: 'state-styles@1', styles: [{
    id: 'follow-light', name: 'Light', domain: 'light',
    rules: [{ states: ['off'], class: 'resting', active: false }, { states: ['on'], class: 'resting', active: true }],
    fallback: { class: 'unknown', active: false },
  }] };
  const states: NativeState[] = ['group', ...ids].map(id => ({ entityId: entity(id), name: id === 'group' ? 'All Lights' : `Light ${id.toUpperCase()}`, state: 'on', brightness: 102 }));
  return { document, house: houseFrom({ states }) };
}
