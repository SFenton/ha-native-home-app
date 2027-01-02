import type { CSSProperties } from 'react';
import { Droplet, Wind } from 'lucide-react';
import { useSourceRead, type NodeOf } from '../shared';
import { isWeatherSource } from '../../../shared/composition/model-reads';
import { projectWeatherPanelForecast, type WeatherPanelForecastAnswer, type WeatherPanelForecastRecord } from '../../projections-panels';
import { useRender } from '../../render-context';
import { MULTICOLOR_SYMBOLS, weatherSymbol } from '../../symbols/multicolor';

/** Home Assistant weather conditions and the words the app writes. */
const conditions: Record<string, { glyph: string; text: string }> = Object.fromEntries(Object.entries({ sunny: 'Sunny', 'clear-night': 'Clear', partlycloudy: 'Partly Cloudy', cloudy: 'Cloudy', fog: 'Foggy', hail: 'Hail', rainy: 'Rain', pouring: 'Heavy Rain', lightning: 'Thunderstorm', 'lightning-rainy': 'Thunderstorm', snowy: 'Snow', 'snowy-rainy': 'Sleet', windy: 'Windy', 'windy-variant': 'Windy', exceptional: 'Weather Alert' }).map(([key, text]) => [key, { glyph: weatherSymbol(key), text }]));
function WeatherGlyph({ kind, size }: { kind: string; size: number }) {
  const art = MULTICOLOR_SYMBOLS[kind] ?? MULTICOLOR_SYMBOLS['cloud.fill'];
  return <svg className="sh-wx-glyph" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">{art.art}</svg>;
}
/** The card's static hour placeholders (`WeatherCardHourPlaceholder`): capsules and a circle at 18% white, nothing animated. */
function HourPlaceholders({ count }: { count: number }) {
  return <div className="sh-wx-hours" aria-hidden="true">{Array.from({ length: count }, (_, i) => <div key={i} className="sh-wx-hour"><i/><i/><i/></div>)}</div>;
}
function DayPlaceholders() {
  return <div className="sh-wx-days" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <div key={i} className="sh-wx-day"><i/><i/><i/></div>)}</div>;
}
function ForecastGlyph({ record, mode, size = 24 }: {
  record: WeatherPanelForecastRecord; mode: NodeOf<'weather-panel'>['props']['initialMode']; size?: number;
}) {
  if (mode === 'precipitation') return <Droplet size={size} aria-hidden="true"/>;
  if (mode === 'wind') return <Wind size={size} aria-hidden="true"/>;
  const known = conditions[record.condition] ?? { glyph: 'cloud.fill' as const };
  return <WeatherGlyph kind={known.glyph} size={size}/>;
}
function ForecastMessage({ state, labels }: {
  state: WeatherPanelForecastAnswer['state']; labels: NodeOf<'weather-panel'>['props']['labels'];
}) {
  return <p className="sh-wx-forecast-message" role="status">{state === 'empty' ? labels.empty : labels.error}</p>;
}
function HourlyForecast({ answer, mode, perPage, title, labels }: {
  answer: WeatherPanelForecastAnswer; mode: NodeOf<'weather-panel'>['props']['initialMode']; perPage: number; title: string;
  labels: NodeOf<'weather-panel'>['props']['labels'];
}) {
  if (answer.state === 'loading') return <><HourPlaceholders count={perPage}/><span className="sh-visually-hidden" role="status">{labels.loading}</span></>;
  if (answer.state !== 'ready') return <ForecastMessage state={answer.state} labels={labels}/>;
  const style = { '--sh-wx-hours-per-page': perPage } as CSSProperties;
  return <div className="sh-wx-hours" data-forecast="" data-repeat-scroll="" role="group" aria-label={title} tabIndex={0} style={style}>{answer.records.map((record, index) =>
    <div className="sh-wx-hour" data-forecast="" role="group" aria-label={record.spoken} key={index}>
      <span className="sh-wx-hour-time">{record.label}</span>
      <span className="sh-wx-forecast-glyph"><ForecastGlyph record={record} mode={mode}/></span>
      <span className="sh-wx-forecast-primary">{record.primary}</span>
      {record.secondary && <span className="sh-wx-forecast-secondary">{record.secondary}</span>}
    </div>)}</div>;
}
function DailyForecast({ answer, mode, labels }: {
  answer: WeatherPanelForecastAnswer; mode: NodeOf<'weather-panel'>['props']['initialMode']; labels: NodeOf<'weather-panel'>['props']['labels'];
}) {
  if (answer.state === 'loading') return <><DayPlaceholders/><span className="sh-visually-hidden" role="status">{labels.loading}</span></>;
  if (answer.state !== 'ready') return <ForecastMessage state={answer.state} labels={labels}/>;
  return <div className="sh-wx-days" data-forecast="">{answer.records.map((record, index) =>
    <div className="sh-wx-day" data-forecast="" role="group" aria-label={record.spoken} key={index}>
      <span className="sh-wx-day-name">{record.label}</span>
      <span className="sh-wx-forecast-glyph"><ForecastGlyph record={record} mode={mode} size={26}/></span>
      <span className="sh-wx-day-primary">{record.primary}</span>
      {record.secondary && <span className="sh-wx-day-secondary">{record.secondary}</span>}
    </div>)}</div>;
}
const dash = <span aria-hidden="true">--</span>;

/**
 * `weather-panel`: the Home weather card in the panel the node asks for (`UKWeatherCard` and its sheet panels). The weather
 * entity gives the condition and temperature. The approved snapshot supplies the Hourly and Daily panel forecasts; only a
 * truly pending source draws the card's own placeholders. The other panel previews are unchanged.
 */
export function WeatherPanelNode({ node }: { node: NodeOf<'weather-panel'> }) {
  const { props } = node;
  const phase = useSourceRead(props.sourceId, ['phase']);
  const condition = useSourceRead(props.sourceId, ['condition']);
  const temperature = useSourceRead(props.sourceId, ['temperature']);
  const { house, overlay, sources, fold } = useRender();
  const source = sources?.find(entry => entry.id === props.sourceId);
  const forecast = (panel: 'hourly' | 'daily'): WeatherPanelForecastAnswer => isWeatherSource(source) && props.modes.includes(props.initialMode)
    ? projectWeatherPanelForecast(source, panel, props.initialMode, house, overlay) : { state: 'error', records: [] };
  const hoursPerPage = fold?.regular ? props.regularHours : props.compactHours;
  const ready = phase.status === 'value' && phase.value === 'ready';
  const loading = phase.status === 'loading';
  const known = ready && condition.status === 'value' ? conditions[String(condition.value)] ?? { glyph: 'cloud.fill' as const, text: String(condition.value) } : undefined;
  const label = loading ? props.labels.loading : known?.text ?? props.labels.error;
  const degrees = ready && temperature.status === 'value' && typeof temperature.value === 'number' ? `${Math.round(temperature.value)}°` : undefined;
  const kind = known?.glyph ?? 'cloud.fill';
  switch (props.panel) {
    case 'hero': return <section className="sh-wx sh-wx-hero" aria-label={node.title}>
      <WeatherGlyph kind={kind} size={72}/><span className="sh-wx-hero-num">{degrees ?? dash}</span><strong className="sh-wx-label">{label}</strong></section>;
    case 'briefing': return <section className="sh-wx sh-wx-card" aria-label={node.title}><strong className="sh-wx-title">{node.title}</strong>
      <p className="sh-wx-brief" data-pending="">{props.labels.empty}</p></section>;
    case 'hourly': return <section className="sh-wx sh-wx-card" aria-label={node.title}><strong className="sh-wx-title">{node.title}</strong>
      <HourlyForecast answer={forecast('hourly')} mode={props.initialMode} perPage={hoursPerPage} title={node.title} labels={props.labels}/></section>;
    case 'daily': return <section className="sh-wx sh-wx-card" aria-label={node.title}><strong className="sh-wx-title">{node.title}</strong>
      <DailyForecast answer={forecast('daily')} mode={props.initialMode} labels={props.labels}/></section>;
    case 'highlights': return <section className="sh-wx sh-wx-highlights" aria-label={node.title}>
      {props.highlights.map(item => <div key={item} className="sh-wx-high" data-kind={item}><span className="sh-wx-high-name">{highlightName[item]}</span><i aria-hidden="true"/></div>)}</section>;
  }
}
const highlightName: Record<NodeOf<'weather-panel'>['props']['highlights'][number], string> = {
  aqi: 'Air Quality', precipitation: 'Precipitation', accumulation: 'Accumulation', humidity: 'Humidity', cloud: 'Cloud Cover', feels: 'Feels Like',
  uv: 'UV Index', wind: 'Wind', sun: 'Sunrise and Sunset', visibility: 'Visibility', pressure: 'Pressure',
};
