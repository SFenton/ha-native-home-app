import type { CompositionDocument } from '../shared/composition/schema';
import type { Overlay, House } from './projections';
import { shownEntity } from './projections';

type Modal = CompositionDocument['modals'][number];
type Ground = Modal['layout']['ground'];
type WeatherSource = Extract<CompositionDocument['dataSources'][number], { model: 'home-weather@1' }>;

/** The static sky the Studio can draw; native owns the moving Weather atmosphere layers. */
export type WeatherAtmosphere =
  | 'day-clear'
  | 'day-cloudy'
  | 'day-rain'
  | 'night-clear'
  | 'night-cloudy'
  | 'night-rain'
  | 'fallback';

const unavailable = (state: string | undefined) => !state || state.trim().toLowerCase() === 'unknown' || state.trim().toLowerCase() === 'unavailable';

function weatherFamily(condition: string): 'clear' | 'cloudy' | 'rain' {
  if (['rainy', 'pouring', 'snowy', 'snowy-rainy', 'hail', 'lightning', 'lightning-rainy'].includes(condition)) return 'rain';
  if (['cloudy', 'partlycloudy', 'fog', 'windy', 'windy-variant', 'exceptional'].includes(condition)) return 'cloudy';
  return 'clear';
}

/** Resolves one authored scene to a static preview sky, with a dark fallback for incomplete or invalid data. */
export function weatherAtmosphere(
  ground: Ground,
  sources: readonly CompositionDocument['dataSources'][number][] | undefined,
  house: House,
  overlay: Overlay,
): WeatherAtmosphere | undefined {
  if (ground === 'host') return undefined;
  const source = sources?.find(item => item.id === ground.sourceId) as WeatherSource | undefined;
  if (!source || source.kind !== 'model' || source.model !== 'home-weather@1') return 'fallback';
  const weather = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
  if (!weather || unavailable(weather.state)) return 'fallback';
  const sunId = source.inputs.sunEntityId?.value;
  const sun = sunId ? shownEntity(house, overlay, sunId) : undefined;
  if (sunId && (!sun || unavailable(sun.state) || !['above_horizon', 'below_horizon'].includes(sun.state))) return 'fallback';
  const night = sun ? sun.state === 'below_horizon' : weather.state === 'clear-night';
  return `${night ? 'night' : 'day'}-${weatherFamily(weather.state)}` as WeatherAtmosphere;
}
