import type { CompositionDocument } from '../shared/composition/schema';
import type { Overlay, House } from './projections';
import { shownEntity } from './projections';

type Modal = CompositionDocument['modals'][number];
type Ground = Modal['layout']['ground'];

/** The static sky the Studio can draw; native owns the moving Weather atmosphere layers. */
type WeatherAtmosphere = 'sunny' | 'night' | 'clouds' | 'fog' | 'rain' | 'storm' | 'snow' | 'wind' | 'exceptional' | 'neutral';

/** Matches native WeatherScene; only sunny takes its day/night choice from the sun entity. */
export function weatherAtmosphere(
  ground: Ground,
  sources: readonly CompositionDocument['dataSources'][number][] | undefined,
  house: House,
  overlay: Overlay,
): WeatherAtmosphere | undefined {
  if (ground === 'host') return undefined;
  const source = sources?.find(item => item.id === ground.sourceId);
  if (source?.kind !== 'model' || source.model !== 'home-weather@1') return undefined;
  switch (shownEntity(house, overlay, source.inputs.weatherEntityId.value)?.state) {
    case 'clear-night': return 'night';
    case 'sunny': {
      const sunId = source.inputs.sunEntityId?.value;
      return sunId && shownEntity(house, overlay, sunId)?.state === 'below_horizon' ? 'night' : 'sunny';
    }
    case 'partlycloudy':
    case 'cloudy': return 'clouds';
    case 'fog': return 'fog';
    case 'rainy':
    case 'pouring': return 'rain';
    case 'lightning':
    case 'lightning-rainy':
    case 'hail': return 'storm';
    case 'snowy':
    case 'snowy-rainy': return 'snow';
    case 'windy':
    case 'windy-variant': return 'wind';
    case 'exceptional': return 'exceptional';
    default: return 'neutral';
  }
}
