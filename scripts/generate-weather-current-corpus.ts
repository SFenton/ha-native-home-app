import { WEATHER_CURRENT_READS_CAPABILITY } from '../src/shared/composition/model-reads';
import { lit, node, read, writeFamily } from './tilecontract-lib';

const sourceId = 'weather-demo';
writeFamily('weather-current', [{
  name: 'pending-weather-current-text',
  note: 'Ordinary Text draws the current weather from a typed source without adding a weather panel.',
  components: [
    node('weather-temperature', 'text', { props: {
      value: read(sourceId, ['degreeText']), style: 'large-title', unavailableText: '--',
      font: { weight: 'thin', digits: 'monospaced', scale: { points: 76, relativeTo: 'large-title' } }, align: 'center',
    } }),
    node('weather-condition', 'text', { props: {
      value: read(sourceId, ['conditionText']), style: 'title3', unavailableText: 'Weather unavailable', align: 'center',
    } }),
  ],
  needs: ['weather-current-reads'], reject: false,
}], { 'weather-current-reads': WEATHER_CURRENT_READS_CAPABILITY }, [{
  id: sourceId, kind: 'model', model: 'home-weather@1',
  inputs: { weatherEntityId: lit('weather.demo_forecast'), units: 'source@1' },
}]);
