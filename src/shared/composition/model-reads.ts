import type { CompositionIssue } from './json';
import type { CompositionDocument, RepeatProps } from './schema';
import { appStateFields } from './app-state';
import { checkPipelineRead } from './pipeline/compile';
import { objectOf, STRING } from './pipeline/shape';
import { DIAL_TEMPERATURE_COMMAND_CAPABILITY } from './dial-control';

/**
 * What a document may read from a model source, in one place for every consumer: a slot `read`, a `read` operand and a condition leaf all
 * resolve a source and a path through `checkModelRead`. A source that has no read fields is not readable.
 */
type Source = CompositionDocument['dataSources'][number];
type Kind = 'string' | 'number' | 'boolean';

/** Capability of the counts `home-status@1` gives. */
export const HOME_STATUS_COUNTS_CAPABILITY = 'sh.home-status-counts@1';
/** The count fields of `home-status@1`, which need `sh.home-status-counts@1`. */
export const homeStatusCountFields = ['count', 'total', 'unavailableCount'] as const;
export const WEATHER_CURRENT_READS_CAPABILITY = 'sh.weather-current-reads@1';
export const WEATHER_FORECAST_READS_CAPABILITY = 'sh.weather-forecast-reads@1';
export const WEATHER_BRIEFING_READS_CAPABILITY = 'sh.weather-briefing-reads@1';
export const WEATHER_HOURLY_RECORDS_CAPABILITY = 'sh.weather-hourly-records@1';
export const WEATHER_SUMMARY_READS_CAPABILITY = 'sh.weather-summary-reads@1';
const weatherForecastFields = {
  todayHigh: 'number', todayLow: 'number', todayRangeText: 'string', forecastStatus: 'string',
} satisfies Record<string, Kind>;
export const weatherBriefingFields = {
  briefingHeadline: 'string', briefingSymbol: 'string', briefingSymbolRole: 'string',
} satisfies Record<string, Kind>;
const weatherSummaryForecastFields = { summaryTodayRange: 'string', summaryTodaySpoken: 'string', summaryBriefingLine: 'string' } satisfies Record<string, Kind>;
export const weatherSummaryFields = {
  summaryCurrentSymbol: 'string', summaryTemperatureText: 'string', ...weatherSummaryForecastFields,
} satisfies Record<string, Kind>;
export const weatherRecordSets = {
  'weather-briefing': { label: 'Weather Briefing', capability: WEATHER_BRIEFING_READS_CAPABILITY, item: objectOf({ text: STRING }) },
  'weather-hourly': { label: 'Hourly Weather', capability: WEATHER_HOURLY_RECORDS_CAPABILITY,
    item: objectOf({ time: STRING, symbol: STRING, temperature: STRING, spoken: STRING }) },
} satisfies Record<NonNullable<RepeatProps['recordSet']>, { label: string; capability: string; item: ReturnType<typeof objectOf> }>;

/** The existing model that owns the forecast store and briefing. */
export function isWeatherSource(source: Source | undefined): source is Extract<Source, { model: 'home-weather@1' }> {
  return source?.kind === 'model' && source.model === 'home-weather@1';
}

/** Forecast reads acquire demand on a page or sheet, including placed saved components. */
export function weatherForecastReadScope(pointer: string): boolean {
  return /^\/document\/(?:(?:pages|modals|levels)\/\d+|componentLibrary)\//.test(pointer);
}
/** An icon or current temperature is not a forecast consumer. */
export function readsWeatherForecast(capability: string, path?: readonly string[]): boolean {
  return capability === WEATHER_FORECAST_READS_CAPABILITY || Object.values(weatherRecordSets).some(record => record.capability === capability)
    || (capability === WEATHER_SUMMARY_READS_CAPABILITY && !!path && Object.hasOwn(weatherSummaryForecastFields, path[0]));
}
const climateDialFields = {
  dialSetpoint: 'number', dialHigh: 'number', dialReading: 'number', dialAction: 'string',
  dialThermal: 'string', dialDimmed: 'boolean', dialRange: 'boolean',
} satisfies Record<string, Kind>;

/** The read fields of a model source and what each reads as; `undefined` when the model is not read by name (or is read some other way). */
export function modelReadFields(source: Source): Record<string, Kind> | undefined {
  if (source.kind !== 'model') return undefined;
  switch (source.model) {
    case 'power-toggle@1': return { stateText: 'string', isOn: 'boolean', phase: 'string', isError: 'boolean' };
    case 'air-purifier@1': case 'bathroom-fan@1': case 'grill@1': case 'humidifier@1':
      return { stateText: 'string', phase: 'string' };
    case 'inventory-summary@1': case 'todo-counts@1': return { stateText: 'string', phase: 'string' };
    case 'home-status@1': return { stateText: 'string', phase: 'string', state: 'string', isActive: 'boolean', count: 'number', total: 'number', unavailableCount: 'number' };
    case 'home-weather@1': return { conditionText: 'string', degreeText: 'string', temperature: 'number', phase: 'string', ...weatherForecastFields, ...weatherBriefingFields, ...weatherSummaryFields };
    case 'climate@1': return {
      phase: 'string',
      ...(source.inputs.tracking ? {
        selectedCount: 'number', criticalCount: 'number', occupiedOnlyCount: 'number',
        totalRooms: 'number', selectedEnabled: 'boolean', criticalEnabled: 'boolean',
      } : {}),
      ...(source.inputs.entityId.startsWith('climate.') ? climateDialFields : {}),
    };
    case 'sprinkler-state@1': return {
      status: 'string', mode: 'string', phase: 'string', batteryPercent: 'number', batteryLow: 'boolean',
      fault: 'boolean', hubConnected: 'boolean', watering: 'boolean', available: 'boolean', rainDelay: 'boolean', smartWatering: 'boolean',
    };
    case 'vacuum@1': return { stateText: 'string', batteryText: 'string', phase: 'string' };
    case 'household-away-status@1': return { mode: 'string', state: 'string', phase: 'string' };
    case 'camera-stream@1': return { stateText: 'string', phase: 'string' };
    case 'alarm-mode@1': case 'security-door@1': return { phase: 'string' };
    case 'app-state@1': return appStateFields[source.inputs.topic];
    default: return undefined;
  }
}

/**
 * Checks a read of a model source by an operand or a condition leaf. `kind` is what a `read` operand asks for; a condition leaf passes none.
 * Returns the issue's code and its pointer suffix (relative to the reference), or undefined when the read is sound; `capability` names what the
 * read needs beyond the source's own.
 */
export function checkModelRead(source: Source, path: readonly string[], kind: 'string' | 'number' | 'boolean' | 'entity-id' | undefined):
  { code: CompositionIssue['code']; suffix: string } | { capability: string } | undefined {
  const at = kind === undefined ? '/path' : '/from/path';
  if (source.kind === 'model' && source.model === 'pipeline@1') {
    const found = checkPipelineRead(source.inputs, path, kind ?? 'string');
    return found ? { code: found.code, suffix: found.suffix === '/as' ? '/as' : at } : undefined;
  }
  const fields = modelReadFields(source);
  if (!fields || path.length !== 1 || !Object.hasOwn(fields, path[0])) return { code: 'invalid_reference', suffix: at };
  if (kind !== undefined && fields[path[0]] !== kind) return { code: 'binding_type', suffix: '/as' };
  if (source.kind === 'model' && source.model === 'climate@1' && Object.hasOwn(climateDialFields, path[0])) {
    return { capability: DIAL_TEMPERATURE_COMMAND_CAPABILITY };
  }
  if (source.kind === 'model' && source.model === 'home-weather@1') {
    if (Object.hasOwn(weatherSummaryFields, path[0])) return { capability: WEATHER_SUMMARY_READS_CAPABILITY };
    if (Object.hasOwn(weatherBriefingFields, path[0])) return { capability: WEATHER_BRIEFING_READS_CAPABILITY };
    return { capability: Object.hasOwn(weatherForecastFields, path[0]) ? WEATHER_FORECAST_READS_CAPABILITY : WEATHER_CURRENT_READS_CAPABILITY };
  }
  return (homeStatusCountFields as readonly string[]).includes(path[0]) && source.kind === 'model' && source.model === 'home-status@1'
    ? { capability: HOME_STATUS_COUNTS_CAPABILITY } : undefined;
}
