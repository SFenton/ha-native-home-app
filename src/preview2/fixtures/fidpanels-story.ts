import type { CompositionDocument } from '../../shared/composition/schema';
import type { NativeState } from '../../shared/native-state';
import { houseFrom, type House } from '../projections';
import deviceControls from './device-controls.json';
import { deviceStates } from './device-house';

/**
 * The story of the panel-fidelity fixes (lane `fidpanels`, `build/research/sim-fidelity-classify.md` items 12, 13 and 16): a made-up house and
 * the surfaces that show them, over the device-controls fixture. A thermostat
 * sheet with the single-target hero, the range hero and the hub, and a sheet that declares `dark` (item 11's appearance check), and a Car page of settings rows in a two-column
 * grid. Synthetic `demo_` ids only. Open it at `/?preview2=1&fixture=fidpanels&surface=modal:modal-fid-thermostat`.
 */

const symbol = (name: string) => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const space = (name: string) => ({ type: 'token', name });
const solid = (red: number, green: number, blue: number) => ({ type: 'solid-rgb', red, green, blue });
const literal = (value: string) => ({ type: 'literal', value });

const sheet = (id: string, title: string, components: unknown[], appearance: 'system' | 'dark' = 'system') => ({
  id, title, icon: symbol('slider.horizontal.3'), parameters: {}, toolbar: { type: 'replace', groups: [] },
  layout: { type: 'column', padding: { top: space('m'), leading: space('l'), bottom: space('m'), trailing: space('l') }, spacing: space('xl'), maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' },
  presentation: { type: 'sheet', width: 'form', height: { type: 'full' }, appearance, placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1',
    close: { type: 'close', visibility: 'root-only', placement: 'trailing', rail: 'keep-horizontal-when-allowed', guard: { type: 'none' } } },
  components,
});
const page = (id: string, title: string, components: unknown[]) => ({
  id, title, icon: symbol('car'), parameters: {}, navigation: { type: 'stack' }, toolbar: { type: 'inherit' },
  layout: { type: 'column', padding: { top: space('m'), leading: space('m'), bottom: space('m'), trailing: space('m') }, spacing: space('m'), maxWidth: { type: 'unbounded' }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' },
  components,
});

const settingsRow = (id: string, title: string, icon: string, item: string, span?: number) => ({
  id, title, type: 'settings-control', layout: span === undefined ? {} : { span }, icon: symbol(icon),
  props: { sourceId: 'demo-settings-household', kind: 'household-read-only', item, subtitle: '' },
});
const weatherPanel = (panel: 'hourly' | 'daily', title: string) => ({
  id: `fid-weather-${panel}`, title, type: 'weather-panel', layout: { span: 1 },
  props: { sourceId: 'fid-weather-source', panel, modes: ['condition'], initialMode: 'condition', highlights: [],
    compactHours: 6, regularHours: 8,
    labels: { loading: 'Loading forecast', empty: 'No forecast', stale: 'Forecast may be out of date', error: 'Forecast unavailable', open: 'Open forecast' } },
});
const forecastEntries = (count: number, step: number) => Array.from({ length: count }, (_, index) => ({
  datetime: new Date(Date.UTC(2026, 10, 24, 12) + step * index).toISOString(),
  temperature: 12 + index, templow: 5 + index, condition: 'sunny',
}));
const byId = (id: string) => {
  const found = (deviceControls.document.pages as { components: { id: string }[] }[]).flatMap(item => item.components).find(item => item.id === id);
  if (!found) throw new Error(`The device-controls fixture has no node "${id}".`);
  return structuredClone(found) as unknown as Record<string, unknown> & { props: Record<string, unknown> };
};

/** The entities the story reads, over the device-controls house: a thermostat and a forecast. */
export const fidpanelsStates: NativeState[] = [
  { entityId: 'climate.demo_single', state: 'heat', name: 'Single', temperature: 71, currentTemperature: 69, hvacAction: 'heating', unit: '°F' },
  { entityId: 'weather.demo_forecast', name: 'Forecast', state: 'sunny', unit: '°C',
    hourlyForecast: forecastEntries(24, 3_600_000), dailyForecast: forecastEntries(7, 86_400_000) },
];

/** The device-controls document with the story surfaces added, and the house they read. */
export function fidpanelsStory(): { document: CompositionDocument; house: House } {
  const document = structuredClone(deviceControls.document) as unknown as CompositionDocument & Record<string, unknown>;
  // The single-target hero reads a thermostat with one set point; the range hero keeps the fixture's heat-cool one.
  const hero = { ...byId('cl-dial'), id: 'fid-dial-single', title: 'Whole Home' }, range = byId('cl-dial-range'), hub = byId('cl-hub');
  hero.props.sourceId = 'fid-climate-single';
  for (const dial of [hero, range]) dial.props.dial = { ...(dial.props.dial as object), size: 'modal' };
  document.modals = [...document.modals,
    sheet('modal-fid-thermostat', 'Thermostat', [hero, range, hub]),
    sheet('modal-fid-dark', 'Dark Sheet', [structuredClone(hub)], 'dark'),
    sheet('modal-fid-weather', 'Forecast', [weatherPanel('hourly', 'Next 24 Hours'), weatherPanel('daily', 'Next Seven Days')], 'dark'),
  ] as CompositionDocument['modals'];
  document.pages = [...document.pages,
    page('page-fid-car', 'Car', [{ id: 'fid-car-grid', title: 'Charge Status', type: 'tile-grid', layout: { span: 1 }, props: { minimum: 'tile-dynamic-type@1', maxColumns: 2, spacing: space('m'), equalRowHeights: false, shortRow: 'share', fold: 'page' },
      children: [settingsRow('fid-car-charge', 'Charge Status', 'bolt.car', 'sensor.demo_car_charge'), settingsRow('fid-car-doors', 'Doors', 'lock', 'sensor.demo_car_doors'),
        settingsRow('fid-car-driver', "Driver's Seat", 'carseat.left', 'sensor.demo_car_driver'), settingsRow('fid-car-passenger', 'Passenger Seat', 'carseat.right', 'sensor.demo_car_passenger'),
        settingsRow('fid-car-climate', 'Climate', 'fanblades', 'sensor.demo_car_climate', 2)] }]),
  ] as CompositionDocument['pages'];
  document.dataSources = [...document.dataSources,
    { id: 'fid-climate-single', kind: 'model', model: 'climate@1', inputs: { entityId: 'climate.demo_single', rangeCommitEntityIds: [], sensorEntityId: 'sensor.demo_single_temp', occupancyEntityId: 'binary_sensor.demo_single_occ' } },
    { id: 'fid-weather-source', kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: literal('weather.demo_forecast'), units: 'source@1' } },
  ] as CompositionDocument['dataSources'];
  return { document, house: houseFrom({ timeZone: 'UTC', states: [...deviceStates, ...fidpanelsStates] }) };
}
