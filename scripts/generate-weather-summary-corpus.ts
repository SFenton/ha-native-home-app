import { WEATHER_SUMMARY_READS_CAPABILITY } from '../src/shared/composition/model-reads';
import { at, lit, node, read, writeFamily } from './tilecontract-lib';

const source = {
  id: 'weather-demo', kind: 'model', model: 'home-weather@1',
  inputs: { weatherEntityId: lit('weather.demo_forecast'), sunEntityId: lit('sun.demo_sun'), units: 'source@1' },
};
const text = (id: string, field: string) => node(id, 'text', {
  props: { value: read(source.id, [field]), style: 'body', unavailableText: '--' },
});
const current = [
  node('current-glyph', 'symbol', {
    props: {
      name: { type: 'bound-symbol', value: read(source.id, ['summaryCurrentSymbol']),
        fallback: { type: 'sf-symbol', name: 'cloud.fill', rendering: 'canonical', unavailable: 'fallback' } },
      size: { points: 40, relativeTo: 'body', maxScale: 2 }, rendering: 'multicolor', trim: 'leading',
    },
    a11y: { element: 'hidden' },
  }),
  text('current-reading', 'summaryTemperatureText'),
];
const forecast = [
  text('range', 'summaryTodayRange'), text('range-spoken', 'summaryTodaySpoken'), text('briefing-first', 'summaryBriefingLine'),
];
const needs = ['weather-summary-reads'];
writeFamily('weather-summary', [
  {
    name: 'pending-weather-summary-current',
    note: 'Night-aware current glyph and unit-bearing current reading do not request forecasts.',
    components: structuredClone(current), needs, reject: false,
  }, {
    name: 'pending-weather-summary-forecast',
    note: 'Generic Text reads the compact range, the spoken range and the first frozen briefing sentence from one source.',
    components: structuredClone(forecast), needs, reject: false,
  }, {
    name: 'weather-summary-unknown-field',
    note: 'The Weather source exposes only the named Summary fields.',
    components: [text('outlook', 'summaryNextWeek')], needs, reject: true,
    expect: { code: 'invalid_reference', pointer: at(0, '/props/value/from/path') },
  }, {
    name: 'weather-summary-undeclared',
    note: 'Summary fields must declare their capability even when they do not acquire forecasts.',
    components: structuredClone(current), needs, reject: true,
    finish: draft => { draft.capabilities = draft.capabilities.filter((id: string) => id !== WEATHER_SUMMARY_READS_CAPABILITY); },
    expect: { code: 'capability_manifest_mismatch', pointer: '/capabilities' },
  },
], { 'weather-summary-reads': WEATHER_SUMMARY_READS_CAPABILITY }, [source]);
