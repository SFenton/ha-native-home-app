import type { CSSProperties } from 'react';
import { ChevronRight, Droplet, Wind } from 'lucide-react';
import { Pressable, useSourceRead, type NodeOf } from '../shared';
import { isWeatherSource } from '../../../shared/composition/model-reads';
import { projectWeatherPanelForecast, type WeatherPanelForecastAnswer, type WeatherPanelForecastRecord } from '../../projections-panels';
import { useRender } from '../../render-context';
import { weatherGlyphs } from './weather-glyphs';

/** Home Assistant weather conditions mapped to the kit's glyphs and the words the app writes. */
const conditions: Record<string, { glyph: keyof typeof weatherGlyphs; text: string }> = {
  sunny: { glyph: 'sunny', text: 'Sunny' }, 'clear-night': { glyph: 'clear-night', text: 'Clear' }, partlycloudy: { glyph: 'partly-cloudy', text: 'Partly Cloudy' },
  cloudy: { glyph: 'cloudy', text: 'Cloudy' }, fog: { glyph: 'cloudy', text: 'Foggy' }, hail: { glyph: 'snow', text: 'Hail' }, rainy: { glyph: 'rain', text: 'Rain' },
  pouring: { glyph: 'rain', text: 'Heavy Rain' }, lightning: { glyph: 'storm', text: 'Thunderstorm' }, 'lightning-rainy': { glyph: 'storm', text: 'Thunderstorm' },
  snowy: { glyph: 'snow', text: 'Snow' }, 'snowy-rainy': { glyph: 'snow', text: 'Sleet' }, windy: { glyph: 'cloudy', text: 'Windy' }, 'windy-variant': { glyph: 'cloudy', text: 'Windy' },
  exceptional: { glyph: 'cloudy', text: 'Weather Alert' },
};
/** A weather glyph, multicolour like Apple Weather. */
function WeatherGlyph({ kind, size }: { kind: keyof typeof weatherGlyphs; size: number }) {
  return <svg className="sh-wx-glyph" viewBox="9.5 3.7 52.8 50.3" width={size * 1.05} height={size} aria-hidden="true" dangerouslySetInnerHTML={{ __html: weatherGlyphs[kind] }}/>;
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
  const known = conditions[record.condition] ?? { glyph: 'cloudy' as const };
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
  const known = ready && condition.status === 'value' ? conditions[String(condition.value)] ?? { glyph: 'cloudy' as const, text: String(condition.value) } : undefined;
  const label = loading ? props.labels.loading : known?.text ?? props.labels.error;
  const degrees = ready && temperature.status === 'value' && typeof temperature.value === 'number' ? `${Math.round(temperature.value)}°` : undefined;
  const kind = known?.glyph ?? 'cloudy';
  const open = node.action ? props.labels.open : undefined;

  const header = <Pressable action={node.action} className="sh-wx-head" label={open ? `${label}${degrees ? `, ${degrees}` : ''}. ${open}` : undefined}>
    <span className="sh-wx-lead"><WeatherGlyph kind={kind} size={40}/><strong className="sh-wx-label">{label}</strong></span>
    <span className="sh-wx-temp"><span className="sh-wx-num">{degrees ?? dash}</span>{node.action && <ChevronRight size={16} aria-hidden="true"/>}</span>
  </Pressable>;

  switch (props.panel) {
    case 'summary': return <section className="sh-wx sh-wx-card" aria-label={node.title}>{header}<hr/>
      <p className="sh-wx-brief" data-pending="">{props.labels.empty}</p><hr/><HourPlaceholders count={props.compactHours > 6 ? 6 : props.compactHours}/></section>;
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
