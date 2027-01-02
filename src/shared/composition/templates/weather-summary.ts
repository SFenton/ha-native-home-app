import type { CompositionNode, ComponentEntry } from '../schema';
import type { Operand, Predicate } from '../expression';
import type { PipelineInputs, PipelineStep } from '../pipeline';
import { arrayOf, objectOf, STRING, NUMBER, orNull } from '../pipeline/shape';
import { typeSteps, newFacts, requestShape } from '../pipeline';
import { defineTemplate, literal, symbol, token, points, insets, rgba } from './parts';

const layout = { span: 1 }, entity = 'weather.example', sun = 'sun.demo_sun';
const conditions = {
  sunny: 'sun.max.fill', 'clear-night': 'moon.stars.fill', partlycloudy: 'cloud.sun.fill', cloudy: 'cloud.fill', rainy: 'cloud.rain.fill', pouring: 'cloud.heavyrain.fill', snowy: 'cloud.snow.fill', 'snowy-rainy': 'cloud.sleet.fill', lightning: 'cloud.bolt.fill', 'lightning-rainy': 'cloud.bolt.rain.fill', fog: 'cloud.fog.fill', hail: 'cloud.hail.fill', windy: 'wind', 'windy-variant': 'wind', exceptional: 'exclamationmark.triangle.fill',
};
const item = (...path: string[]): Operand => ({ type: 'item', path });
const read = (sourceId: string, path: string[], as: 'string' | 'number' = 'string'): Operand => ({ type: 'read', from: { type: 'source', sourceId, path }, as, missing: 'unavailable' });
const map = (of: Operand, cases: Record<string, string>, otherwise = 'cloud.fill'): Operand => ({ type: 'map', of, cases: Object.entries(cases).map(([equals, then]) => ({ equals, then: literal(then) })), otherwise: literal(otherwise) });
const format = (pattern: string, args: Record<string, Operand>, formats?: Extract<Operand, { type: 'format' }>['formats']): Operand => ({ type: 'format', pattern, args, ...(formats ? { formats } : {}) });
const digits = { number: { maximumFractionDigits: 0 } };
const exists = (value: Operand): Predicate => ({ type: 'exists', value });
const text = (id: string, title: string, value: Operand, style: 'headline' | 'title3' | 'footnote' | 'caption1' | 'subheadline' | 'large-title' = 'footnote', unavailableText = '--', extra: Partial<Extract<CompositionNode, { type: 'text' }>['props']> = {}): Extract<CompositionNode, { type: 'text' }> => ({ id, title, type: 'text', layout, props: { value: { type: 'expr', value, fallback: unavailableText }, style, unavailableText, ...extra } });
const glyph = (id: string, title: string, name: Extract<CompositionNode, { type: 'symbol' }>['props']['name'], size: number, trim?: 'leading'): CompositionNode => ({ id, title, type: 'symbol', layout, props: { name, size: { points: size }, rendering: 'multicolor', ...(trim ? { trim } : {}) }, a11y: { element: 'hidden' } });
const state = (id: string, in_: string[]): Predicate => ({ type: 'state', sourceId: id, path: ['state'], in: in_ });
const night: Predicate = { type: 'compare', op: 'above', left: { type: 'count', of: [{ test: state('src-sun', ['below_horizon']) }, { test: { type: 'compare', op: 'eq', left: literal(1), right: literal(1) } }] }, right: literal(1) };
const condition = read('src-entity', ['state']);
const conditionText = { type: 'choose' as const, cases: [{ when: state('src-entity', ['unavailable', 'unknown']), then: literal('Weather Unavailable') }], otherwise: { type: 'map' as const, of: condition, cases: Object.entries({ sunny: 'Sunny', 'clear-night': 'Clear', partlycloudy: 'Partly Cloudy', cloudy: 'Cloudy', rainy: 'Rain', pouring: 'Heavy Rain', snowy: 'Snow', 'snowy-rainy': 'Sleet', lightning: 'Thunderstorm', 'lightning-rainy': 'Thunderstorm', fog: 'Foggy', hail: 'Hail', windy: 'Windy', 'windy-variant': 'Windy', exceptional: 'Weather Alert' }).map(([equals, then]) => ({ equals, then: literal(then) })), otherwise: format('{state}', { state: condition }, { state: { text: { case: 'words' } } }) } };
const nightCases = [{ when: { type: 'all' as const, of: [night, state('src-entity', ['sunny'])] }, then: symbol('moon.stars.fill') }, { when: { type: 'all' as const, of: [night, state('src-entity', ['partlycloudy'])] }, then: symbol('cloud.moon.fill') }, { when: { type: 'all' as const, of: [night, state('src-entity', ['rainy'])] }, then: symbol('cloud.moon.rain.fill') }];
const headerSymbol = { type: 'bound-symbol' as const, value: { type: 'choose' as const, cases: nightCases.map(entry => ({ when: entry.when, then: literal(entry.then.name) })), otherwise: map(condition, conditions) }, fallback: symbol('cloud.fill') };
const today = read('today', ['rangeText']), high = item('temperature'), low = item('templow');
const todayInputs: PipelineInputs = { title: 'Today', parameters: [], request: { type: 'ha-subscription', kind: 'weather-forecast', entityId: literal(entity), forecastType: 'daily' }, steps: [
  { id: 'forecast', op: 'get', path: ['forecast'] }, { id: 'today', op: 'first' },
  { id: 'range', op: 'map', fields: { high, low, rangeText: format('H:{high}°  L:{low}°', { high, low }, { high: digits, low: digits }), spokenRange: format('High {high} degrees, low {low} degrees', { high, low }, { high: digits, low: digits }) } },
], output: { kind: 'record' }, schema: objectOf({ high: orNull(NUMBER), low: orNull(NUMBER), rangeText: orNull(STRING), spokenRange: orNull(STRING) }) };
const hourlyInputs: PipelineInputs = { title: 'Hourly', parameters: [], request: { type: 'ha-subscription', kind: 'weather-forecast', entityId: literal(entity), forecastType: 'hourly' }, steps: [
  { id: 'forecast', op: 'get', path: ['forecast'] }, { id: 'limit', op: 'limit', count: 24 },
  { id: 'hours', op: 'map', fields: { id: format('{at}', { at: { type: 'index' } }), time: { type: 'choose', cases: [{ when: { type: 'compare', op: 'eq', left: { type: 'index' }, right: literal(0) }, then: literal('Now') }], otherwise: format('{time}', { time: item('datetime') }, { time: { date: { style: 'hour' } } }) }, condition: item('condition'), symbol: map(item('condition'), conditions), temperature: item('temperature'), spoken: format('{time}, {temperature} degrees', { time: item('datetime'), temperature: item('temperature') }, { time: { date: { style: 'hour' } }, temperature: digits }) } },
], output: { kind: 'records', max: 24 }, schema: arrayOf(objectOf({ id: STRING, time: STRING, condition: orNull(STRING), symbol: STRING, temperature: orNull(NUMBER), spoken: orNull(STRING) })) };
const flow = (id: string, inputs: PipelineInputs): NonNullable<ComponentEntry['flows']>[number] => ({ id, kind: 'model', model: 'pipeline@1', inputs: { ...inputs, schema: typeSteps(inputs.steps, requestShape(inputs.request), new Map(), '', newFacts()).at(-1) ?? inputs.schema } });
const range = text('weather-range-text', 'Today high and low', today, 'footnote');
range.visibleWhen = exists(today); range.whenUnknown = 'hide';
const holder: CompositionNode = { id: 'weather-range-holder', title: 'Range placeholder', type: 'shape', layout, props: { form: 'rect', width: 1, height: 16, fill: rgba(0, 0, 0, 0) }, visibleWhen: { type: 'not', of: exists(today) }, whenUnknown: 'show' };
const feels = read('src-entity', ['attributes', 'apparent_temperature'], 'number'), humidity = read('src-entity', ['attributes', 'humidity'], 'number');
const status = text('weather-status', 'Status', format('Feels like {feels}° · Humidity {humidity}%', { feels, humidity }, { feels: digits, humidity: digits }), 'footnote');
status.visibleWhen = { type: 'all', of: [exists(feels), exists(humidity)] }; status.whenUnknown = 'hide';
const hour = (id: string, title: string, value: Operand, style: 'caption1' | 'footnote' = 'caption1'): CompositionNode => text(id, title, value, style, '--', { align: 'center' });
const temperature = text('weather-temperature', 'Temperature', format('{t}°', { t: read('src-entity', ['attributes', 'temperature'], 'number') }, { t: digits }), 'large-title', '--', { font: { weight: 'thin', digits: 'monospaced', scale: { points: 64, relativeTo: 'large-title', maxPoints: 96 } } });
const root: CompositionNode = { id: 'weather-summary', title: 'Weather Summary', type: 'stack', layout, props: { axis: 'vertical', spacing: token('m'), padding: insets(16, 16), surface: { type: 'module', density: 'thin' }, dividers: { width: 1, ink: rgba(120, 120, 128, .25) } }, children: [
  { id: 'weather-header', title: 'Header', type: 'stack', layout, props: { axis: 'horizontal', align: 'center', distribution: 'spread', spacing: token('m'), collapse: { to: 'vertical', when: ['accessibility-size', 'overflow'], fits: ['weather-range'] } }, children: [
    glyph('weather-condition-icon', 'Condition icon', headerSymbol, 40, 'leading'), { id: 'weather-range', title: 'Condition and range', type: 'stack', layout, props: { axis: 'vertical', spacing: points(2) }, children: [text('weather-condition', 'Condition', conditionText, 'headline', 'Weather Unavailable'), range, holder] }, temperature,
  ] },
  status,
  { id: 'weather-hours', title: 'Hourly forecast', type: 'repeat', layout, props: { providerId: 'hours', axis: 'horizontal', layout: 'horizontal-carousel', key: ['id'], limit: 24, spacing: points(0), carousel: { sizing: { type: 'count', compact: 6, regular: 9, minimum: 2, scaleByTextSize: [1, .8, .5, .34] }, snap: 'page', indicator: 'pill-dots', buttons: 'regular-width', buttonPlacement: 'edges', label: 'Hourly forecast', previousLabel: 'Previous hours', nextLabel: 'Next hours' }, cellMinHeight: 80, messageMinHeight: 72, messageStyle: 'leading-footnote', stalePresentation: 'hidden', placeholder: { count: 24, presentation: 'decorative' }, loadingText: 'Loading hourly forecast', emptyText: 'No hourly forecast', unavailableText: 'Hourly forecast unavailable', errorText: 'Hourly forecast unavailable', staleText: 'Hourly forecast unavailable' }, children: [
    { id: 'weather-hour-cell', title: 'Hour', type: 'stack', layout, props: { axis: 'vertical', align: 'center', spacing: points(4) }, children: [hour('weather-hour-time', 'Time', item('time')), glyph('weather-hour-symbol', 'Condition', { type: 'bound-symbol', value: item('symbol'), fallback: symbol('cloud.fill') }, 22), hour('weather-hour-temperature', 'Temperature', format('{t}°', { t: item('temperature') }, { t: digits }), 'footnote')] },
    { id: 'weather-hour-placeholder', title: 'Loading hour', type: 'stack', layout, props: { axis: 'vertical', align: 'center', spacing: points(8) }, children: [ ...[28, 22, 28].map((width, index): CompositionNode => ({ id: `weather-hour-placeholder-${index}`, title: 'Placeholder', type: 'shape', layout, props: { form: 'capsule', width, height: index === 1 ? 22 : 8, fill: rgba(120, 120, 128, .25) } })) ] },
  ] },
] };
export const weatherSummary = defineTemplate({
  id: 'tpl-weather-summary', category: 'weather', name: 'Weather Summary', description: 'An editable weather card with a current condition and hourly forecast.', glyph: 'cloud.sun', accepts: ['weather'], quickAdd: ['weather'], styles: [],
  sample: { entityId: 'weather.demo', name: 'Weather', states: ['sunny', 'partlycloudy', 'rainy', 'unavailable'], attributes: { temperature: 76, apparent_temperature: 75, humidity: 60 } },
  questions: [
    { param: 'entity', kind: 'entity-id', label: 'Weather', role: 'entity', fields: [{ source: 'src-entity', field: 'entityId/value' }, { source: 'today', field: 'inputs/request/entityId/value' }, { source: 'hours', field: 'inputs/request/entityId/value' }] },
    { param: 'sun', kind: 'entity-id', label: 'Sun', role: 'entity', initial: () => 'sun.demo_sun', fields: [{ source: 'src-sun', field: 'entityId/value' }] },
  ],
  entry: { id: 'tpl-weather-summary', name: 'Weather Summary', sources: [{ id: 'src-entity', kind: 'ha-entity', entityId: literal(entity) }, { id: 'src-sun', kind: 'ha-entity', entityId: literal(sun) }], flows: [flow('today', todayInputs), flow('hours', hourlyInputs)], node: root },
});
