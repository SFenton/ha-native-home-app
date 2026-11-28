import { WEATHER_CURRENT_READS_CAPABILITY, WEATHER_FORECAST_READS_CAPABILITY } from '../src/shared/composition/model-reads';
import { authoredWeatherHero } from '../src/shared/composition/weather-hero-edit';
import { lit, writeFamily } from './tilecontract-lib';

const sourceId = 'weather-demo';
const hero = authoredWeatherHero({
  id: 'weather-hero', title: 'Weather', type: 'weather-panel', layout: { span: 1 },
  props: { panel: 'hero', sourceId, initialMode: 'condition', modes: ['condition'], highlights: [], compactHours: 6, regularHours: 9,
    labels: { loading: 'Loading forecast', empty: 'No forecast', stale: 'Saved forecast - offline', error: 'Forecast unavailable', open: 'Open forecast.' } },
}, part => `weather-${part}`);
if (!hero) throw new Error('A passive Hero must convert');
writeFamily('weather-forecast', [{
  name: 'pending-weather-forecast-hero',
  note: 'An authored Section and a centered Stack hold generic Text for the Weather Hero, today’s range and the forecast status notice.',
  components: [hero], needs: ['weather-current-reads', 'weather-forecast-reads'], reject: false,
}], {
  'weather-current-reads': WEATHER_CURRENT_READS_CAPABILITY, 'weather-forecast-reads': WEATHER_FORECAST_READS_CAPABILITY,
}, [{ id: sourceId, kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: lit('weather.demo_forecast'), units: 'source@1' } }]);
