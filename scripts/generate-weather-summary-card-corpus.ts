import { authoredWeatherSummary } from '../src/shared/composition/weather-summary-edit';
import { lit, writeFamily } from './tilecontract-lib';

const sourceId = 'weather-demo';
const summary = authoredWeatherSummary({
  id: 'weather-summary', type: 'weather-panel', title: 'Weather', layout: { span: 1 },
  action: { type: 'present', modalId: 'modal-swatch', arguments: {}, ifPresented: 'reject' },
  props: { sourceId, panel: 'summary', modes: ['condition'], initialMode: 'condition', highlights: [], compactHours: 6, regularHours: 9,
    labels: { loading: 'Loading forecast', empty: 'No forecast', stale: 'Saved forecast - offline', error: 'Forecast unavailable', open: 'Open forecast.' } },
}, part => `summary-${part}`);
if (!summary) throw new Error('The Summary fixture must be convertible');

writeFamily('weather-summary-card', [{
  name: 'pending-weather-summary-card-editable',
  note: 'The Home Summary uses generic parts, retaining its modal action and the shared Weather source.',
  components: [summary], needs: [], reject: false,
}], {}, [{
  id: sourceId, kind: 'model', model: 'home-weather@1',
  inputs: { weatherEntityId: lit('weather.demo_forecast'), sunEntityId: lit('sun.demo_sun'), units: 'source@1' },
}]);
