import { WEATHER_BRIEFING_READS_CAPABILITY, WEATHER_FORECAST_READS_CAPABILITY } from '../src/shared/composition/model-reads';
import { authoredWeatherBriefing } from '../src/shared/composition/weather-briefing-edit';
import { at, lit, PAGE, writeFamily } from './tilecontract-lib';

const sourceId = 'weather-demo';
const briefing = authoredWeatherBriefing({
  id: 'weather-briefing', title: 'Today', type: 'weather-panel', layout: { span: 1 },
  props: { panel: 'briefing', sourceId, initialMode: 'condition', modes: ['condition'], highlights: [], compactHours: 6, regularHours: 9,
    labels: { loading: 'Loading forecast', empty: 'No forecast', stale: 'Saved forecast - offline', error: 'Forecast unavailable', open: 'Open forecast.' } },
}, part => `briefing-${part}`);
if (!briefing) throw new Error('A passive briefing must convert');
const needs = ['weather-briefing-reads', 'weather-forecast-reads'];
const repeatPath = '/children/0/children/1';
writeFamily('weather-briefing', [
  {
    name: 'pending-weather-briefing-repeat',
    note: 'A generic Repeat reads ordered frozen Weather Briefing sentences. Text and Symbol read the same source without a new pipeline.',
    components: [briefing], needs, reject: false,
  },
  {
    name: 'weather-briefing-wrong-provider',
    note: 'A Weather Briefing Repeat cannot read a non-weather provider.',
    components: [structuredClone(briefing)], needs, reject: true,
    tweak: envelope => { envelope.document.pages[PAGE].components[0].children[0].children[1].props.providerId = 'weather-other'; },
    expect: { code: 'binding_type', pointer: at(0, `${repeatPath}/props/providerId`) },
  },
  {
    name: 'weather-briefing-unknown-item',
    note: 'Briefing sentences expose only the text field, not the underlying weather data.',
    components: [structuredClone(briefing)], needs, reject: true,
    tweak: envelope => {
      envelope.document.pages[PAGE].components[0].children[0].children[1].children[0].children[1].props.value = {
        type: 'expr', value: { type: 'item', path: ['temperature'] },
      };
    },
    expect: { code: 'invalid_reference', pointer: at(0, `${repeatPath}/children/0/children/1/props/value/value/path`) },
  },
], {
  'weather-briefing-reads': WEATHER_BRIEFING_READS_CAPABILITY, 'weather-forecast-reads': WEATHER_FORECAST_READS_CAPABILITY,
}, [
  { id: sourceId, kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: lit('weather.demo_forecast'), units: 'source@1' } },
  { id: 'weather-other', kind: 'ha-entity', entityId: lit('sensor.demo_garden') },
]);
