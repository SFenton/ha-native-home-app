import type { CompositionDocument, RepeatProps } from '../shared/composition/schema';
import { solidColor } from '../shared/composition/fill-css';
import { titleCase } from '../shared/composition/pipeline/text';
import type { Json } from '../shared/types';
import type { RecordsAnswer } from './flow-records';
import { browserTimeZone } from './live-house';
import type { House, Overlay, Projection } from './projections';
import { shownEntity } from './projections';

type Source = CompositionDocument['dataSources'][number];

const isDead = (state: string | undefined) => !state || ['unavailable', 'unknown'].includes(state.trim().toLowerCase());
const rgb = (fill: { type: string } | undefined) => solidColor(fill) ?? null;
const conditionWords = new Map([
  ['clear-night', 'Clear Night'], ['lightning-rainy', 'Storms'], ['partlycloudy', 'Partly Cloudy'],
  ['pouring', 'Heavy Rain'], ['rainy', 'Rain'], ['snowy', 'Snow'], ['snowy-rainy', 'Wintry Mix'],
  ['windy-variant', 'Windy Clouds'],
]);
const conditionSymbols = new Map([
  ['sunny', 'sun.max.fill'], ['clear-night', 'moon.stars.fill'], ['partlycloudy', 'cloud.sun.fill'],
  ['rainy', 'cloud.rain.fill'], ['pouring', 'cloud.heavyrain.fill'], ['snowy', 'cloud.snow.fill'],
  ['snowy-rainy', 'cloud.sleet.fill'], ['lightning', 'cloud.bolt.fill'], ['lightning-rainy', 'cloud.bolt.rain.fill'],
  ['fog', 'cloud.fog.fill'], ['hail', 'cloud.hail.fill'], ['windy', 'wind'], ['windy-variant', 'smoke.fill'],
  ['exceptional', 'exclamationmark.triangle.fill'],
]);
const briefingUnavailable = "Today's outlook appears once Pirate Weather returns forecast data.";
const conditionText = (state: string) => conditionWords.get(state) ?? titleCase(state.replace(/[-_]/g, ' '));
const degreeText = (value: number | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const rounded = Math.round(value);
  return rounded >= -(2 ** 63) && rounded < 2 ** 63 ? `${rounded}°` : undefined;
};
const unitWithoutDegree = (unit: string | undefined) => unit?.trim() ? unit.replaceAll('°', '') : 'F';
const weatherNightSymbols = new Map([['sunny', 'moon.stars.fill'], ['partlycloudy', 'cloud.moon.fill'], ['rainy', 'cloud.moon.rain.fill']]);

function currentWeatherSymbol(source: Extract<Source, { model: 'home-weather@1' }>, house: House, overlay: Overlay, condition: string) {
  const sunId = source.inputs.sunEntityId?.value;
  const night = sunId && shownEntity(house, overlay, sunId)?.state === 'below_horizon';
  return (night ? weatherNightSymbols.get(condition) : undefined) ?? conditionSymbols.get(condition) ?? 'cloud.fill';
}

/** Repeat reads only the existing snapshot; it does not request forecasts or infer their cache age. */
export function projectWeatherRecords(source: Extract<Source, { model: 'home-weather@1' }>, set: NonNullable<RepeatProps['recordSet']>,
  house: House, overlay: Overlay, limit: number): RecordsAnswer {
  const weather = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
  switch (set) {
    case 'weather-briefing': {
      const records = (weather?.weatherBriefing?.sentences ?? [briefingUnavailable]).slice(0, limit).map(text => ({ text }));
      return { state: records.length ? 'ready' : 'empty', records };
    }
    case 'weather-hourly': {
      if (!house.states) return { state: 'loading', records: [] };
      if (!weather) return { state: 'unavailable', records: [] };
      if (!weather.hourlyForecast) return { state: 'error', records: [] };
      if (!weather.hourlyForecast.length) return { state: 'empty', records: [] };
      const formatter = new Intl.DateTimeFormat('en-US', { timeZone: browserTimeZone(house.timeZone), hour: 'numeric', hour12: true });
      const unit = unitWithoutDegree(weather.unit);
      const records = weather.hourlyForecast.slice(0, limit).map((hour, index) => {
        const timestamp = Date.parse(hour.datetime);
        const time = index === 0 ? 'Now' : Number.isFinite(timestamp) ? formatter.format(timestamp) : `${index}h`;
        const symbol = conditionSymbols.get(hour.condition ?? '') ?? 'cloud.fill';
        const temperature = degreeText(hour.temperature);
        const condition = hour.condition ? conditionText(hour.condition) : 'Weather Unavailable';
        return { time, symbol, temperature: temperature ?? '--', spoken: `${time} ${condition} ${temperature ? temperature + unit : '--'}` };
      });
      return { state: 'ready', records };
    }
  }
}

/** Reads the resolved snapshot if supplied, otherwise only the real current condition and the unavailable sentence. */
export function projectWeatherBriefing(source: Extract<Source, { model: 'home-weather@1' }>, house: House, overlay: Overlay, field: string): Json | undefined {
  const weather = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
  const briefing = weather?.weatherBriefing;
  const condition = weather && !isDead(weather.state) ? weather.state : '';
  switch (field) {
    case 'briefingHeadline': return briefing?.headline ?? (condition ? conditionText(condition) : 'Weather unavailable');
    case 'briefingSymbolRole': return briefing?.symbolRole ?? 'condition';
    case 'briefingSymbol': return briefing?.symbol ?? currentWeatherSymbol(source, house, overlay, condition);
    default: return undefined;
  }
}

/** Summary fields are resolved from the supplied weather snapshot and its existing sun input. */
export function projectWeatherSummary(source: Extract<Source, { model: 'home-weather@1' }>, house: House, overlay: Overlay, field: string): string | undefined {
  const weather = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
  switch (field) {
    case 'summaryCurrentSymbol':
      return currentWeatherSymbol(source, house, overlay, weather && !isDead(weather.state) ? weather.state : '');
    case 'summaryTemperatureText': {
      const degree = degreeText(weather?.temperature);
      return degree ? degree + unitWithoutDegree(weather?.unit) : '--';
    }
    case 'summaryTodayRange':
    case 'summaryTodaySpoken': {
      const today = weather?.dailyForecast?.[0];
      if (!today) return field === 'summaryTodayRange' ? '' : undefined;
      const high = degreeText(today.temperature), low = degreeText(today.templow);
      const range = [high && `H:${high}`, low && `L:${low}`].filter(Boolean).join('  ');
      return field === 'summaryTodayRange' ? range : `Today ${today.condition ? conditionText(today.condition) : 'Weather Unavailable'} ${range}`;
    }
    case 'summaryBriefingLine': {
      const line = weather?.weatherBriefing?.sentences[0];
      return line && line !== briefingUnavailable ? line : undefined;
    }
    default: return undefined;
  }
}

/**
 * The models the panel drawings read, beside the ones `projectSource` resolves itself. `home-weather@1` gives the weather
 * entity's condition, temperature and the forecasts already in the snapshot; `room-navigation@1` gives its authored items.
 * Any other model is `undefined`, which `projectSource` turns into an unavailable source.
 */
export function projectPanelSource(source: Source, house: House, overlay: Overlay): Projection | undefined {
  if (source.kind !== 'model') return undefined;
  switch (source.model) {
    case 'home-weather@1': {
      const found = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
      const phase = !house.states ? 'loading' : !found || isDead(found.state) ? 'unavailable' : 'ready';
      const daily = found?.dailyForecast, hourly = found?.hourlyForecast;
      const todayHigh = daily?.[0]?.temperature, todayLow = daily?.[0]?.templow;
      const high = degreeText(todayHigh), low = degreeText(todayLow);
      const forecastStatus = !house.states ? 'loading' : !daily || !hourly ? 'error' : daily.length || hourly.length ? 'ready' : 'empty';
      const fields: Record<string, Json> = {
        phase, forecastStatus, todayRangeText: [high && `High: ${high}`, low && `Low: ${low}`].filter(Boolean).join('  '),
      };
      if (todayHigh !== undefined && Number.isFinite(todayHigh)) fields.todayHigh = todayHigh;
      if (todayLow !== undefined && Number.isFinite(todayLow)) fields.todayLow = todayLow;
      if (found && phase === 'ready') {
        fields.condition = found.state;
        fields.conditionText = conditionText(found.state);
        fields.unit = found.unit ?? null;
        if (typeof found.temperature === 'number' && Number.isFinite(found.temperature)) {
          fields.temperature = found.temperature;
          const degrees = degreeText(found.temperature);
          if (degrees !== undefined) fields.degreeText = degrees;
        }
      }
      return { model: source.model, phase, fields };
    }
    case 'room-navigation@1': {
      const items: Json = source.items.map(item => ({
        id: item.id, title: item.title, icon: item.icon.name, fill: rgb(item.fill), bodyHint: item.bodyHint,
        visibilitySourceId: item.visibility?.sourceId ?? null, visibleStates: item.visibility?.states ?? null,
      }));
      return { model: source.model, phase: house.states ? 'ready' : 'loading', fields: { phase: house.states ? 'ready' : 'loading', items } };
    }
    default: return undefined;
  }
}
