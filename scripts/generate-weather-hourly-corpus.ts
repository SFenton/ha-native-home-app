import { WEATHER_HOURLY_RECORDS_CAPABILITY } from '../src/shared/composition/model-reads';
import type { RepeatNode } from '../src/shared/composition/schema';
import { at, lit, PAGE, writeFamily } from './tilecontract-lib';

const item = (field: string) => ({ type: 'item' as const, path: [field] });
const text = (field: string) => ({ type: 'expr' as const, value: item(field) });
const repeat: RepeatNode = {
  id: 'forecast-hours', type: 'repeat', title: 'Hourly Forecast', layout: { span: 1 },
  props: {
    providerId: 'weather-demo', recordSet: 'weather-hourly', axis: 'horizontal', spacing: { type: 'points', value: 8 }, limit: 24,
    paging: { compact: 6, regular: 9, minimum: 2, indicator: true, buttons: 'regular-width', label: 'Forecast pages' },
    placeholder: { count: 6 }, loadingText: 'Loading hours', emptyText: 'No hourly forecast', unavailableText: 'No weather source',
    errorText: 'Hourly forecast failed', staleText: 'Saved hours',
  },
  children: [{
    id: 'forecast-hour', type: 'stack', title: 'Forecast Hour', layout: {},
    props: { axis: 'vertical', spacing: { type: 'points', value: 4 }, align: 'center' },
    a11y: { element: 'group', role: 'text', label: text('spoken') },
    children: [{
      id: 'forecast-hour-time', type: 'text', title: 'Time', layout: {},
      props: { style: 'caption1', align: 'center', value: text('time'), unavailableText: '--' },
    }, {
      id: 'forecast-hour-symbol', type: 'symbol', title: 'Condition', layout: {},
      props: {
        name: { type: 'bound-symbol', value: item('symbol'), fallback: { type: 'sf-symbol', name: 'cloud.fill', rendering: 'canonical', unavailable: 'fallback' } },
        size: { points: 20, relativeTo: 'body' }, rendering: 'multicolor',
      },
      a11y: { element: 'hidden' },
    }, {
      id: 'forecast-hour-temperature', type: 'text', title: 'Temperature', layout: {},
      props: { style: 'body', align: 'center', value: text('temperature'), unavailableText: '--' },
    }],
  }, {
    id: 'forecast-hour-placeholder', type: 'stack', title: 'Hour Placeholder', layout: {},
    props: { axis: 'vertical', spacing: { type: 'points', value: 0 } }, a11y: { element: 'hidden' },
    children: [{
      id: 'forecast-hour-dash', type: 'text', title: 'Placeholder Dash', layout: {},
      props: { style: 'body', align: 'center', value: { type: 'literal', value: '--' }, unavailableText: '--' },
    }],
  }],
};

const needs = ['weather-hourly-records'];
writeFamily('weather-hourly', [
  {
    name: 'pending-weather-hourly-repeat',
    note: 'A standalone horizontal Repeat renders the condition hours over the Weather source using an authored cell, paging, and placeholder.',
    components: [repeat], needs, reject: false,
  },
  {
    name: 'weather-hourly-wrong-provider',
    note: 'Hourly Weather cannot read a raw entity or an arbitrary records provider.',
    components: [structuredClone(repeat)], needs, reject: true,
    tweak: envelope => { envelope.document.pages[PAGE].components[0].props.providerId = 'weather-other'; },
    expect: { code: 'binding_type', pointer: at(0, '/props/providerId') },
  },
  {
    name: 'weather-hourly-unknown-item',
    note: 'The condition hour has no field for wind speed.',
    components: [structuredClone(repeat)], needs, reject: true,
    tweak: envelope => { envelope.document.pages[PAGE].components[0].children[0].children[0].props.value = text('windSpeed'); },
    expect: { code: 'invalid_reference', pointer: at(0, '/children/0/children/0/props/value/value/path') },
  },
], { 'weather-hourly-records': WEATHER_HOURLY_RECORDS_CAPABILITY }, [
  { id: 'weather-demo', kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: lit('weather.demo_forecast'), units: 'source@1' } },
  { id: 'weather-other', kind: 'ha-entity', entityId: lit('sensor.demo_garden') },
]);
