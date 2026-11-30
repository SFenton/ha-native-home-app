import type { CompositionDocument, RepeatProps } from '../shared/composition/schema';
import type { NativeForecast, NativeState } from '../shared/native-state';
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
const unitWithoutDegree = (unit: string | undefined, fallback = 'F') => unit?.trim() ? unit.replaceAll('°', '') : fallback;
const forecastAmount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const windAmount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const measureText = (value: number | undefined, unit: string | undefined): string | undefined => {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const amount = forecastAmount.format(value);
  if (amount === undefined) return undefined;
  return unit?.trim() ? `${amount} ${unit.trim()}` : amount;
};
const percentText = (value: number | undefined): string | undefined => {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return `${Math.round(value)}%`;
};
const windText = (value: number | undefined, unit: string | undefined): string | undefined => {
  if (value === undefined || !Number.isFinite(value) || value < 0) return undefined;
  const amount = value > 0 && value < 1 ? '<1' : windAmount.format(value);
  return `${amount} ${unitWithoutDegree(unit, 'mph')}`;
};

type WeatherPanelMode = 'condition' | 'precipitation' | 'wind';
export interface WeatherPanelForecastRecord {
  label: string;
  condition: string;
  primary: string;
  secondary?: string;
  spoken: string;
}
export interface WeatherPanelForecastAnswer {
  state: 'loading' | 'ready' | 'empty' | 'error';
  records: WeatherPanelForecastRecord[];
}

function hourLabel(hour: NativeForecast, index: number, formatter: Intl.DateTimeFormat): string {
  if (index === 0) return 'Now';
  const timestamp = Date.parse(hour.datetime);
  return Number.isFinite(timestamp) ? formatter.format(timestamp) : `${index}h`;
}

function conditionHour(hour: NativeForecast, time: string, unit: string) {
  const symbol = conditionSymbols.get(hour.condition ?? '') ?? 'cloud.fill';
  const degrees = degreeText(hour.temperature);
  const condition = hour.condition ? conditionText(hour.condition) : 'Weather Unavailable';
  return { time, symbol, temperature: degrees ?? '--', spoken: `${time} ${condition} ${degrees ? degrees + unit : '--'}` };
}

function panelHourRecord(forecast: NativeForecast, index: number, weather: NativeState, mode: WeatherPanelMode,
  formatter: Intl.DateTimeFormat): WeatherPanelForecastRecord {
  const label = hourLabel(forecast, index, formatter);
  const condition = forecast.condition ?? '';
  switch (mode) {
    case 'condition': {
      const { temperature, spoken } = conditionHour(forecast, label, unitWithoutDegree(weather.unit));
      return { label, condition, primary: temperature, spoken };
    }
    case 'precipitation': {
      const amount = measureText(forecast.precipitation, weather.precipitationUnit);
      const chance = percentText(forecast.precipitationProbability) ?? 'Unavailable';
      return { label, condition, primary: chance, secondary: amount, spoken: `${label} precipitation ${chance}` };
    }
    case 'wind': {
      const speed = windText(forecast.windSpeed, weather.windSpeedUnit) ?? '--';
      return { label, condition, primary: speed, spoken: `${label} wind ${speed}` };
    }
  }
}

function panelDayRecord(forecast: NativeForecast, index: number, weather: NativeState, mode: WeatherPanelMode,
  formatter: Intl.DateTimeFormat): WeatherPanelForecastRecord {
  const timestamp = Date.parse(forecast.datetime);
  const label = index === 0 ? 'Today' : Number.isFinite(timestamp) ? formatter.format(timestamp) : `Day ${index + 1}`;
  const condition = forecast.condition ? conditionText(forecast.condition) : 'Weather Unavailable';
  switch (mode) {
    case 'condition': {
      const high = degreeText(forecast.temperature), low = degreeText(forecast.templow);
      const range = [high && `H:${high}`, low && `L:${low}`].filter(Boolean).join('  ');
      return { label, condition: forecast.condition ?? '', primary: low ?? '--', secondary: high ?? '--',
        spoken: `${label} ${condition}${range ? ` ${range}` : ''}` };
    }
    case 'precipitation': {
      const amount = measureText(forecast.precipitation, weather.precipitationUnit) ?? 'Unavailable';
      const chance = percentText(forecast.precipitationProbability) ?? 'Unavailable';
      return { label, condition: forecast.condition ?? '', primary: amount, secondary: chance, spoken: `${label} precipitation ${amount} ${chance}` };
    }
    case 'wind': {
      const speed = windText(forecast.windSpeed, weather.windSpeedUnit) ?? '--';
      return { label, condition: forecast.condition ?? '', primary: speed, spoken: `${label} wind ${speed}` };
    }
  }
}

/** Resolves the legacy Hourly or Daily panel from the existing weather source, snapshot and overlay only. */
export function projectWeatherPanelForecast(source: Extract<Source, { model: 'home-weather@1' }>, panel: 'hourly' | 'daily',
  mode: WeatherPanelMode, house: House, overlay: Overlay): WeatherPanelForecastAnswer {
  if (!house.states) return { state: 'loading', records: [] };
  const weather = shownEntity(house, overlay, source.inputs.weatherEntityId.value);
  if (!weather) return { state: 'error', records: [] };
  const forecasts = panel === 'hourly' ? weather.hourlyForecast : weather.dailyForecast;
  if (!forecasts) return { state: 'error', records: [] };
  if (!forecasts.length) return { state: 'empty', records: [] };
  const timeZone = browserTimeZone(house.timeZone);
  const hourly = panel === 'hourly';
  const formatter = new Intl.DateTimeFormat('en-US', hourly ? { timeZone, hour: 'numeric', hour12: true } : { timeZone, weekday: 'short' });
  const records = forecasts.slice(0, hourly ? 24 : 7).map((forecast, index) => hourly
    ? panelHourRecord(forecast, index, weather, mode, formatter)
    : panelDayRecord(forecast, index, weather, mode, formatter));
  return { state: 'ready', records };
}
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
      const records = weather.hourlyForecast.slice(0, limit).map((hour, index) => conditionHour(hour, hourLabel(hour, index, formatter), unit));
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
