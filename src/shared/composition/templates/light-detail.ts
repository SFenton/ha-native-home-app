import type { Operand, Predicate } from '../expression';
import { LIGHT_FADE_SECONDS } from '../commit-fade';
import { lightSwipeEnabled, lightSwipeValue } from '../light-operands';
import { defineTemplate, entitySource, insets, is, literal, SOURCE, symbol, token } from './parts';

const EXAMPLE = 'light.example_lamp';
const read = (key: string, as: 'number' | 'string' | 'list' = 'string'): Operand => ({ type: 'read', from: { type: 'source', sourceId: SOURCE, path: ['attributes', key] }, as, missing: 'unavailable' });
const includes = (key: string): Predicate => ({ type: 'compare', op: 'eq', left: { type: 'list-includes', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'supported_color_modes'] }, value: literal(key) }, right: literal(true) });
const service = (field: string, value: Operand) => ({ type: 'call-service' as const, domain: 'light', service: 'turn_on', target: { entity_id: literal(EXAMPLE) }, data: { type: 'object' as const, fields: { [field]: value } } });
const available = { condition: is('on', 'off'), whenUnknown: 'disabled' as const };
const target = (node: string, field: string) => ({ node, field: `${field}/target/entity_id/value` });
const rgb = (key: string, label: string, value: number[]) => ({ id: key, label, mode: 'rgb' as const, value });
const kelvin = (key: string, label: string, value: number) => ({ id: key, label, mode: 'kelvin' as const, value });
const effect = read('effect');
const selected = (name: string): Predicate => ({ type: 'compare', op: 'eq', left: effect, right: literal(name) });
export const lightDetail = defineTemplate({
  id: 'tpl-light-detail', category: 'lighting', name: 'Light Detail Sheet', shortName: 'Light Detail', description: 'Brightness, color, temperature and effects for a light. Lists show up to 12 effects.', glyph: 'sliders-horizontal',
  accepts: ['light'], quickAdd: [], styles: [], sample: { entityId: EXAMPLE, name: 'Lamp', states: ['on', 'off', 'unavailable'] },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Light', role: 'entity', fields: [{ source: SOURCE, field: 'entityId/value' }, target('light-level', 'action'), target('light-color', 'props/color/channels/0/action'), target('light-warmth', 'props/color/channels/0/action'), target('light-effect', 'props/optionsFrom/action'), target('light-effect', 'props/options/0/action'), target('light-effect', 'props/options/1/action')] },
    { param: 'title', kind: 'text', label: 'Name', role: 'title', initial: () => 'Light', fields: [{ node: 'light-detail', field: 'title' }] },
  ],
  entry: { id: 'tpl-light-detail', name: 'Light Detail Sheet', sources: [entitySource(EXAMPLE)], node: {
    id: 'light-detail', title: 'Light', type: 'stack', layout: { span: 1 }, props: { axis: 'vertical', spacing: token('m'), padding: insets(16, 16), surface: { type: 'module', density: 'thin' } },
    children: [
      { id: 'light-level', title: 'Brightness', type: 'bound-control', layout: { span: 1 }, icon: symbol('sun.max'), props: { kind: 'slider', range: { min: 0, max: 100, step: 1 }, format: '{value}%', commit: 'release', value: lightSwipeValue(), unavailableText: 'Unavailable' }, enabledWhen: lightSwipeEnabled(), action: { ...service('brightness_pct', { type: 'control' }), data: { type: 'object', fields: { brightness_pct: { type: 'control' }, transition: literal(LIGHT_FADE_SECONDS) } } } },
      { id: 'light-color', title: 'Color', type: 'bound-control', layout: { span: 1 }, props: { kind: 'color-picker', unavailableText: 'Unavailable', commit: { mode: 'settle', quietMs: 250 }, color: { channels: [{ mode: 'rgb', value: { type: 'source', sourceId: SOURCE, path: ['attributes', 'rgb_color'] }, action: service('rgb_color', { type: 'control' }) }], presets: [rgb('amber', 'Amber', [255, 160, 64]), rgb('coral', 'Coral', [255, 92, 92]), rgb('sky', 'Sky', [90, 170, 255]), rgb('green', 'Green', [70, 210, 120]), rgb('violet', 'Violet', [170, 100, 245]), rgb('white', 'White', [255, 255, 255])] } }, enabledWhen: available, visibleWhen: { type: 'any', of: ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].map(includes) } },
      { id: 'light-warmth', title: 'Temperature', type: 'bound-control', layout: { span: 1 }, props: { kind: 'color-picker', unavailableText: 'Unavailable', commit: { mode: 'settle', quietMs: 250 }, color: { channels: [{ mode: 'kelvin', value: read('color_temp_kelvin', 'number'), range: { min: 2000, max: 6500, step: 100 }, action: service('color_temp_kelvin', { type: 'control' }) }], presets: [kelvin('warm', 'Warm', 2700), kelvin('daylight', 'Daylight', 4000), kelvin('cool', 'Cool', 6000)] } }, enabledWhen: available, visibleWhen: includes('color_temp') },
      { id: 'light-effect', title: 'Effect', type: 'bound-control', layout: { span: 1 }, icon: symbol('sparkles'), props: { kind: 'choice', face: 'dropdown', unavailableText: 'Unavailable', optionsFrom: { from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'effect_list'] }, current: { type: 'choose', cases: [{ when: is('off'), then: literal('None') }, { when: { type: 'exists', value: effect }, then: effect }], otherwise: literal('None') }, labels: 'title-case', action: service('effect', { type: 'control' }) }, options: [{ id: 'none', label: 'None', selectedWhen: { type: 'any', of: [{ type: 'not', of: { type: 'exists', value: effect } }, selected('none')] }, action: service('effect', literal('none')) }, { id: 'colorloop', label: 'Colorloop', selectedWhen: selected('colorloop'), action: service('effect', literal('colorloop')) }] }, enabledWhen: available, visibleWhen: { type: 'compare', op: 'above', left: { type: 'list-count', from: { type: 'source', sourceId: SOURCE, path: ['attributes', 'effect_list'] } }, right: literal(0) } },
    ],
  } },
});
