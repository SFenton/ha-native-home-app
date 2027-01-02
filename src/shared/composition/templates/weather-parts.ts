import type { CompositionNode } from '../schema';
import type { Operand, Predicate } from '../expression';
import { literal, symbol } from './parts';
import type { ValueDomain } from '../schema';
export const layout = { span: 1 };
export function unitDomain(field: string, cases: Record<string, [number, number]>, otherwise: [number, number]): ValueDomain {
  const operand = read('src-entity', ['attributes', field]);
  const bound = (index: 0 | 1): Operand => ({ type: 'map', of: operand, cases: Object.entries(cases).map(([equals, values]) => ({ equals, then: literal(values[index]) })), otherwise: literal(otherwise[index]) });
  return { min: bound(0), max: bound(1) };
}
export const pressureDomain = () => unitDomain('pressure_unit', { inHg: [28.64, 31.01], kPa: [97, 105], Pa: [97000, 105000], hPa: [970, 1050], mbar: [970, 1050] }, [0, 0]);
export const visibilityDomain = () => unitDomain('visibility_unit', { km: [0, 16], m: [0, 16000], mi: [0, 10] }, [0, 10]);
export const feelsDomain = () => unitDomain('temperature_unit', { '°C': [-7, 7] }, [-12, 12]);
export const conditions = {
  sunny: 'sun.max.fill', 'clear-night': 'moon.stars.fill', partlycloudy: 'cloud.sun.fill', cloudy: 'cloud.fill', rainy: 'cloud.rain.fill', pouring: 'cloud.heavyrain.fill', snowy: 'cloud.snow.fill', 'snowy-rainy': 'cloud.sleet.fill', lightning: 'cloud.bolt.fill', 'lightning-rainy': 'cloud.bolt.rain.fill', fog: 'cloud.fog.fill', hail: 'cloud.hail.fill', windy: 'wind', 'windy-variant': 'wind', exceptional: 'exclamationmark.triangle.fill',
};
export const item = (...path: string[]): Operand => ({ type: 'item', path });
export const read = (sourceId: string, path: string[], as: 'string' | 'number' = 'string'): Operand => ({ type: 'read', from: { type: 'source', sourceId, path }, as, missing: 'unavailable' });
export const map = (of: Operand, cases: Record<string, string>, otherwise = 'cloud.fill'): Operand => ({ type: 'map', of, cases: Object.entries(cases).map(([equals, then]) => ({ equals, then: literal(then) })), otherwise: literal(otherwise) });
export const format = (pattern: string, args: Record<string, Operand>, formats?: Extract<Operand, { type: 'format' }>['formats']): Operand => ({ type: 'format', pattern, args, ...(formats ? { formats } : {}) });
export const digits = { number: { maximumFractionDigits: 0 } };
export const exists = (value: Operand): Predicate => ({ type: 'exists', value });
export const text = (id: string, title: string, value: Operand, style: 'headline' | 'title3' | 'footnote' | 'caption1' | 'subheadline' | 'large-title' | 'section-title' = 'footnote', unavailableText = '--', extra: Partial<Extract<CompositionNode, { type: 'text' }>['props']> = {}): Extract<CompositionNode, { type: 'text' }> => ({ id, title, type: 'text', layout, props: { value: { type: 'expr', value, fallback: unavailableText }, style, unavailableText, ...extra } });
export const glyph = (id: string, title: string, name: Extract<CompositionNode, { type: 'symbol' }>['props']['name'], size: number, trim?: 'leading'): CompositionNode => ({ id, title, type: 'symbol', layout, props: { name, size: { points: size }, rendering: 'multicolor', ...(trim ? { trim } : {}) }, a11y: { element: 'hidden' } });
export const state = (id: string, in_: string[]): Predicate => ({ type: 'state', sourceId: id, path: ['state'], in: in_ });
export const night: Predicate = { type: 'compare', op: 'above', left: { type: 'count', of: [{ test: state('src-sun', ['below_horizon']) }, { test: { type: 'compare', op: 'eq', left: literal(1), right: literal(1) } }] }, right: literal(1) };
export const condition = read('src-entity', ['state']);
export const conditionText = { type: 'choose' as const, cases: [{ when: state('src-entity', ['unavailable', 'unknown']), then: literal('Weather Unavailable') }], otherwise: { type: 'map' as const, of: condition, cases: Object.entries({ sunny: 'Sunny', 'clear-night': 'Clear', partlycloudy: 'Partly Cloudy', cloudy: 'Cloudy', rainy: 'Rain', pouring: 'Heavy Rain', snowy: 'Snow', 'snowy-rainy': 'Sleet', lightning: 'Thunderstorm', 'lightning-rainy': 'Thunderstorm', fog: 'Foggy', hail: 'Hail', windy: 'Windy', 'windy-variant': 'Windy', exceptional: 'Weather Alert' }).map(([equals, then]) => ({ equals, then: literal(then) })), otherwise: format('{state}', { state: condition }, { state: { text: { case: 'words' } } }) } };
export const nightCases = [{ when: { type: 'all' as const, of: [night, state('src-entity', ['sunny'])] }, then: symbol('moon.stars.fill') }, { when: { type: 'all' as const, of: [night, state('src-entity', ['partlycloudy'])] }, then: symbol('cloud.moon.fill') }, { when: { type: 'all' as const, of: [night, state('src-entity', ['rainy'])] }, then: symbol('cloud.moon.rain.fill') }];
export const headerSymbol = { type: 'bound-symbol' as const, value: { type: 'choose' as const, cases: nightCases.map(entry => ({ when: entry.when, then: literal(entry.then.name) })), otherwise: map(condition, conditions) }, fallback: symbol('cloud.fill') };
